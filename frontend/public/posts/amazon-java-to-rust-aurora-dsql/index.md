---
title: Why Amazon rewrote a database from the JVM to Rust
description: Aurora DSQL started 100% on the JVM and shipped 100% in Rust. A case study of the GC pauses, the 10x rewrite, the mistake in the middle, and why Amazon still runs on Java.
date: 2026-12-23
tags: [java, rust, jvm, system-design, case-study, aws]
cover: listing-cover.svg
ogImage: cover.png
coverAlt: An ink-drawn coffee cup and a rust-coloured crab at either end of a line, with a database between them
featured: true
---

Two engineers at Amazon had never written a line of C, C++ or Rust. They were given a component that their team had spent **years** tuning in Kotlin, from 2,000 up to 3,000 transactions per second, and asked to rewrite it in Rust.

A few weeks later it compiled. They hadn't tried to make it fast. It did **30,000**.

That component is part of [Aurora DSQL](https://aws.amazon.com/rds/aurora/dsql/), Amazon's distributed SQL database. The project, in Amazon's own words, "started 100% in JVM and finished 100% Rust". It's the best-documented JVM-to-Rust move I know of, and it's usually told as "Java slow, Rust fast".

I write Java for a living, so I read the engineers' account and the research paper to see whether that's true. It isn't, quite. The real story is about **arithmetic**, and about a mistake Amazon made halfway through that has nothing to do with speed.

> [!NOTE]
> **What's sourced and what's mine.** Amazon's facts and figures come from [the engineers' write-up on Werner Vogels's blog](https://www.allthingsdistributed.com/2025/05/just-make-it-scale-an-aurora-dsql-story.html) (May 2025) and the [Aurora DSQL paper](https://arxiv.org/abs/2607.13276) (July 2026). The code is a toy I wrote to explain the ideas, not Amazon's code. The JVM language Amazon used was **Kotlin**, which runs on the same virtual machine and garbage collectors as Java.

## 1. First, is Amazon leaving Java?

No. While one team was moving a database to Rust, the rest of the company was doing something far bigger: **upgrading** its Java.

| | What happened | Scale |
| --- | --- | --- |
| Java → **newer Java** | Apps moved from Java 8 or 11 to 17 | [Tens of thousands of production applications](https://aws.amazon.com/blogs/devops/amazon-q-developer-just-reached-a-260-million-dollar-milestone/), and a claimed $260 million a year in savings |
| JVM → **Rust** | Aurora DSQL | One database |
| **Rust from the start** | Firecracker (the microVMs behind Lambda), ShardStore (a storage engine inside S3) | [Over 40,000 lines](https://www.cs.utexas.edu/~bornholt/papers/shardstore-sosp21.pdf) for ShardStore in 2021 |

The dollar figure is Amazon's own estimate, published while promoting its upgrade tool, so take it with some salt. But the direction is clear. Rust is winning a specific kind of job at Amazon: storage engines, virtual machines, database internals. So the useful question isn't "Java or Rust?" It's **"what is special about that job?"**

## 2. The database they were trying to build

A normal relational database has one machine that accepts writes. DSQL's goal was to have no such machine: every part should scale out on its own. So the team split the database into separate services.

```mermaid
flowchart TD
  C[Your app] --> QP["Query processor<br/>Postgres engine in a microVM"]
  QP -->|"&nbsp;reads&nbsp;"| S[("Storage nodes")]
  QP -->|"&nbsp;COMMIT&nbsp;"| A["Adjudicator<br/>did anyone else write these keys?"]
  A -->|"&nbsp;no conflict&nbsp;"| J["Journals<br/>durable, ordered logs"]
  J --> X["Crossbar<br/>merges every journal into one order"]
  X -->|"&nbsp;changes&nbsp;"| S
```

Follow one `UPDATE`:

1. The **query processor** runs your SQL. The write isn't sent anywhere yet; it's only remembered locally.
2. On `COMMIT`, an **adjudicator** checks whether another transaction has written the same rows since yours began. If so, yours is rejected and you retry. There are no locks.
3. If you win, the whole transaction goes to **one journal**. At that moment it's durable.
4. The **crossbar** reads all the journals, merges them into a single order, and sends each storage node the changes it cares about.

Step 3 is a clever trade. Writing to a single journal, however many rows you touched, makes commits simple. Need more write capacity? Add journals.

But look at step 4. To know the correct order, the crossbar has to hear from **every** journal. The team made writes easy by making reads hard, and that is where the JVM got into trouble.

## 3. The arithmetic that broke it

A garbage collector occasionally pauses your program. In an ordinary web service, that's no drama. One request in a hundred is slow, and your p99 graph has a small bump.

Now suppose a request can't finish until **40 machines** have all answered. You're no longer asking "is this machine paused?" You're asking "is **any** of them paused?"

![Three rows of machines. With 1 machine, 1% of requests meet a pause; with 10 machines, about 10%; with 40 machines, about 33%.](/posts/amazon-java-to-rust-aurora-dsql/fanout.svg "Every machine is equally healthy in all three rows. Only the number you wait for has changed.")

If each machine is paused 1% of the time, the chance that at least one is paused is `1 - 0.99ⁿ`:

```chart
{
  "type": "line",
  "caption": "Chance that a request meets at least one paused machine (%), by number of machines it waits for. Calculated, not measured.",
  "data": {
    "labels": ["1", "10", "40", "100", "500"],
    "datasets": [
      { "label": "Each paused 1% of the time", "data": [1.0, 9.6, 33.1, 63.4, 99.3] },
      { "label": "Each paused 0.1% of the time", "data": [0.1, 1.0, 3.9, 9.5, 39.4] }
    ]
  }
}
```

Move the slider and watch the slow requests take over:

```sim
fan-out
```

The same thing in Java. This program pretends that a healthy machine answers in 1 ms and a paused one in 100 ms ([download it](FanOut.java)):

```java
for (int r = 0; r < REQUESTS; r++) {
    int slowest = NORMAL_MS;
    for (int h = 0; h < hosts; h++) {
        if (random.nextDouble() < PAUSE_CHANCE) slowest = PAUSED_MS;
    }
    latency[r] = slowest;          // we wait for every host, so the slowest one wins
    if (slowest == PAUSED_MS) slow++;
}
```

```text
hosts  hit a pause   p50     p99
    1         1.0%    1 ms    1 ms
   10         9.5%    1 ms  100 ms
   40        32.9%    1 ms  100 ms
  100        63.4%  100 ms  100 ms
```

Read the last row again. At 100 hosts, the **median** request takes 100 ms, even though every machine is fast 99% of the time. The rare case has become the normal case.

### What Amazon saw

To check their fears, the team simulated the crossbar, adding occasional one-second stalls. With 40 hosts:

| | Expected | Simulated |
| --- | --- | --- |
| Throughput | 1,000,000 TPS | **about 6,000 TPS** |
| Tail latency | 1 second | **10 seconds** |

That's under 1% of the target. As they added hosts, the chance of a transaction meeting at least one GC pause "approached 100%". Buffering was a worry too: when one subscriber falls behind, someone has to hold its data, and data held in memory is what a garbage collector has to keep track of.

> [!IMPORTANT]
> This is the heart of the case study. The JVM wasn't slow **on average**. The design turned every machine's **worst** moment into everyone's problem, and adding machines, the usual cure, made it worse.

The part I'd copy first isn't the language. It's that they found this in a **simulation**, before it was a production incident.

## 4. The options on the table

| Option | For | Against |
| --- | --- | --- |
| **Tune the JVM**: allocate less, tune the collector | The team knew how | Years of it had taken the adjudicator from 2,000 to 3,000 TPS |
| **C or C++** | No garbage collector | Gives up memory safety |
| **Rust** | No garbage collector, and memory safe | Nobody on the team knew it |

They called a language switch "a one-way door": easy to walk through, very hard to come back. So they didn't start with the crossbar, the part that worried them most. They picked the **adjudicator**, because it was:

- **small**, and simpler than the crossbar,
- **connected**, since a Rust client for the journal already existed,
- **comparable**, because a tuned Kotlin version was there to race against.

That last point is what makes it a good experiment instead of a leap of faith. If Rust had lost, they'd have lost two engineers for a few weeks.

## 5. The rewrite: 3,000 to 30,000

```chart
{
  "type": "bar",
  "height": 260,
  "caption": "Adjudicator throughput reported by Amazon (transactions per second)",
  "data": {
    "labels": ["Kotlin, at first", "Kotlin, after years of tuning", "Rust, first version"],
    "datasets": [{ "label": "TPS", "data": [2000, 3000, 30000] }]
  }
}
```

It's a spectacular result, and worth reading carefully. Amazon **doesn't explain where the 10x came from**, and doesn't publish the test setup. A rewrite also gives you a second chance at the design, whatever the language. So it's evidence about *this component*. It is not a rule that Rust is ten times faster than the JVM.

To see what might differ, here's a toy adjudicator. Two people want seat 12A, and only one can have it. In Java ([full file](Adjudicator.java)):

```java
record Transaction(long startedAt, List<String> writes) {}

private final Map<String, Long> lastCommit = new HashMap<>();
private long clock = 0;

/** Returns the commit time, or empty if someone else won the race for a key. */
OptionalLong tryCommit(Transaction tx) {
    for (String key : tx.writes()) {
        if (lastCommit.getOrDefault(key, 0L) > tx.startedAt()) return OptionalLong.empty();
    }
    clock++;
    for (String key : tx.writes()) lastCommit.put(key, clock);
    return OptionalLong.of(clock);
}
```

And in Rust ([full file](adjudicator.rs)):

```rust
/// Returns the commit time, or None if someone else won the race for a key.
fn try_commit(&mut self, tx: Transaction) -> Option<u64> {
    let conflict = tx.writes.iter()
        .any(|key| self.last_commit.get(key).is_some_and(|&at| at > tx.started_at));
    if conflict {
        return None;
    }
    self.clock += 1;
    for key in tx.writes {
        self.last_commit.insert(key, self.clock); // the key moves into the map: no copy
    }
    Some(self.clock)
} // whatever tx still owns is freed here, at a point you can see in the source
```

Run either one and Asha gets the seat. The Rust version prints:

```text
asha: Some(1)
ravi: None
```

The logic is nearly line-for-line identical. What differs is **what happens to memory**:

| | Java | Rust |
| --- | --- | --- |
| The commit time in the map | A `Long`: usually a separate object, reached through a pointer | The number itself, stored inside the table |
| The transaction, after the call | Garbage, once nothing refers to it. The collector finds it later | Its keys move into the map; the rest is freed at the closing brace |
| Who decides when to clean up | The runtime | The code, at a point you can see |

Multiply that by every transaction, all day, and you can see how a service that mostly makes small, short-lived objects might behave very differently. That's my reading, though, not Amazon's published explanation.

### The compiler that says no

Freeing memory at a brace sounds dangerous. What if someone still needs it? Suppose I try to commit Asha's transaction a second time:

```text
error[E0382]: use of moved value: `asha`
35 |     println!("asha: {:?}", adjudicator.try_commit(asha));
   |                                                   ---- value moved here
36 |     println!("ravi: {:?}", adjudicator.try_commit(ravi));
37 |     println!("asha again: {:?}", adjudicator.try_commit(asha));
   |                                                         ^^^^ value used here after move
```

That's real `rustc` output, slightly trimmed. Each value has one owner. I gave Asha's transaction away, so I can't use it again, and the program **doesn't compile**. Java would accept the same line without a murmur.

This is the bargain. Java cleans up while your program runs. Rust makes you prove, before it runs, that cleaning up is safe. The DSQL team quotes a saying from the Rust community: "with Rust you have the hangover first".

## 6. The memory bugs they almost shipped

DSQL uses Postgres to parse and plan SQL. Postgres is over a million lines of C, and the team plugged into it with extensions instead of forking it. Those extensions were first written in **C**. It seemed sensible: they were already reading C all day.

Then a code review of "a seemingly simple data structure" turned up **several memory safety bugs**.

Their conclusion was subtle. Postgres's C is reliable because it has been tested for decades. *Their* C was brand new. They point to [Android's research](https://security.googleblog.com/2024/09/eliminating-memory-safety-vulnerabilities-Android.html) showing that most new bugs live in new code. So the old C could stay, but **new** code should be in a memory-safe language. The extensions moved to Rust.

If you come from Java, notice what this means. You've had memory safety all along. For C and C++ teams, Rust's big offer is **safety**. For Java teams, you already own that, and the offer is **control over latency and memory**. Those are different reasons, and many "rewrite it in Rust" arguments quietly mix them up.

## 7. The mistake: two languages, one brain

Now the part I found most useful.

After the adjudicator, the team made a very reasonable plan:

- **Data plane** (the hot path that touches every transaction) → Rust.
- **Control plane** (creating clusters, scaling, operations) → stay in **Kotlin**.

It's what I would have proposed. A few milliseconds don't matter in a control plane, the libraries existed, and the engineers were productive. Amazon's verdict: "It also turned out to be the wrong one."

It wasn't about speed. DSQL's control plane notices when a cluster is getting hot and rearranges it, so it has to **reason about the data plane**, using the same rules. With two languages:

```mermaid
flowchart LR
  R["One rule<br/>for example, when to split a shard"] --> K["Kotlin version<br/>control plane"]
  R --> U["Rust version<br/>data plane"]
  K --> D{"Slightly<br/>different?"}
  U --> D
  D -->|"each side passes its own tests"| B["Fails only when<br/>they meet"]
```

- They couldn't share a library, so the same logic was **written twice** and drifted apart.
- They couldn't share the **simulation tests**, the very tool that had found the crossbar problem.
- They stayed in sync with documents and whiteboards, and each misunderstanding became an expensive debug-fix-deploy cycle.

(The shard example in the diagram is mine; Amazon doesn't say which rules drifted.)

So they rewrote the control plane in Rust too. By then, a year later, the internal libraries had caught up, and the Kotlin developers weren't asking "do we have to?" but "when can we start?"

> [!TIP]
> **Lesson:** Split languages where two systems share a **contract**, such as an API or a message format. Don't split them where they share **logic**. If you'd want to put it in a common library, it belongs in one language.

## 8. What they got

With everything in Rust, the team reports that p99 latency "tracked very close" to the median. Look back at the output in section 3 and you'll see why that matters more than the 10x. When every request waits for many machines, **being predictable is being fast**.

The paper gives real numbers for the finished system. These are p99 latencies from a small benchmark that reads and writes rows by primary key:

| Operation | One region | Two regions |
| --- | --- | --- |
| `SELECT` | 1.4 ms | about 2 ms |
| `UPDATE` | 2.3 ms | about 3 ms |
| `COMMIT` | 7.4 ms | about 30 ms |

`COMMIT` is the slow one because it's the step that checks for conflicts and makes the data durable, across data centres or even regions. Don't credit Rust alone for these. Buffering writes locally and avoiding locks are **design** decisions, and they'd help in any language.

As for productivity, they had assumed Rust would be slower to work in than Java, and say that "turned out to be an illusion" once people were past the learning curve. That came with real support, though: an internal book about the system, weekly learning sessions, and Rust experts to think through hard problems with.

## 9. Would modern Java have saved them?

It's the question every Java developer asks, and it's a fair one.

The JVM has changed. [Generational ZGC](https://openjdk.org/jeps/439), which arrived in JDK 21, does nearly all its work while your program keeps running, and is designed for pauses of **no more than 1 millisecond**, even on very large heaps. The one-second stalls in that simulation are not what you should expect from it.

So would it have been enough? I don't know, and Amazon doesn't say which collector or JDK they tested. Here's what I'd weigh:

- **It attacks the exact problem in section 3.** A 1 ms pause multiplied across 40 machines is a very different graph from a 1 second pause.
- **It isn't free.** A concurrent collector does its work on CPU cores and memory your program could have used. Pauses shrink, but the total work doesn't vanish.
- **It doesn't explain away the 10x.** That was a *throughput* gap, so pauses may not be the whole story.

The article itself says that modern Java like JDK 21 offers performance that's "more than enough for many services". For most of us, the cheapest big win is to **upgrade the JDK and measure**, which is exactly what the rest of Amazon did.

## 10. Should you do this?

| Your situation | What I'd do |
| --- | --- |
| Typical CRUD service, time spent waiting on a database | Stay on Java. The language isn't your bottleneck |
| GC pauses visible in p99, on an old JDK | Upgrade, try ZGC, measure again |
| Slow because of N+1 queries or a missing index | Fix that. Rust would only wait for the same query faster |
| One small, hot component with a clean API and a strict latency budget | A good candidate for a Rust **experiment** |
| Requests that fan out to dozens of nodes you own | Take tail latency seriously from day one, whatever the language |
| Proxies, storage engines, agents, tight memory limits | Rust is a strong default |
| Nobody else at your company writes Rust | Count the cost of being alone: hiring, on-call, libraries |

Before proposing a rewrite, I'd want a yes to all of these:

- [ ] Have we **profiled**, and is the runtime really the problem?
- [ ] Have we tried a **current JDK** and a low-pause collector?
- [ ] Is there a **small** first piece with an existing version to race against?
- [ ] Did we agree on the **number** that means success, and the one that means stop?
- [ ] Does the boundary cut through a **contract**, not through shared logic?
- [ ] Will **more than two people** be able to fix it at 3 AM?

## 11. Quick quiz

1. Each machine is paused 1% of the time. Roughly how often does a request that waits for 100 of them hit a pause?
2. Why did adding machines make the crossbar worse?
3. The crossbar was the real problem. Why rewrite the adjudicator first?
4. Why did a control plane that didn't need Rust's speed end up in Rust?
5. A colleague says "Amazon proved Rust is 10x faster than Java." What's wrong with that?

> [!NOTE]
> **Answers.** **1** — About 63% of the time. **2** — It has to hear from every journal, so each extra machine is one more chance of waiting for a paused one. **3** — It was small, had the client it needed, and had a tuned Kotlin version to compare with. **4** — It shared logic and simulation tests with the data plane, and keeping two versions in step cost more than a rewrite. **5** — It was one component, against Kotlin, with no published test setup, and a rewrite can improve the design too.

## TL;DR

- Amazon **isn't abandoning Java**. It upgraded tens of thousands of apps to Java 17 and moved **one database**, Aurora DSQL, from the JVM to Rust.
- The trigger was **fan-out**: when a request waits for many machines, rare GC pauses become common. A 40-host simulation reached about **6,000 TPS instead of a million**.
- They tested the idea on a **small** component. Two Rust beginners went from **3,000 to 30,000 TPS**.
- Keeping the control plane in Kotlin was the **mistake**, because shared logic drifted apart between two languages.
- Most services should **upgrade the JDK and profile first**. Rust earns its cost when predictable latency is the product.

The headline says Amazon chose Rust over Java. What I took from it is quieter. They simulated before they built, tried the small thing first, kept something to compare against, and changed their minds in public when they were wrong. You can do all of that on Monday, in Java.

*New to what the JVM does behind the scenes? Start with [how Java code actually runs](/blog/how-java-code-runs-inside-the-jvm).*
