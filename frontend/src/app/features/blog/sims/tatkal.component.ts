import { Component, OnDestroy, computed, signal } from '@angular/core';
import { BERTHS, PEOPLE, TatkalResult, book } from './tatkal.model';

const COUNTDOWN_MS = 4_000;
const OPENING = 10 * 3_600_000;

@Component({
  selector: 'app-tatkal-sim',
  standalone: true,
  styleUrl: './sim.scss',
  styles: `
    .counter { display: flex; flex-wrap: wrap; align-items: center; gap: 16px 24px; padding: 18px; border-radius: 6px; background: var(--bg-2); }
    .clock { font: 500 32px/1.2 var(--mono); font-variant-numeric: tabular-nums; color: var(--fg); }
    .counter button { min-width: 150px; min-height: 52px; }
    .message { flex: 1 1 180px; font-size: 14px; line-height: 1.5; color: var(--muted); }
    .message:empty { flex-basis: 0; }
    .headline { margin-top: 20px; font-size: 20px; line-height: 1.35; font-weight: 500; color: var(--fg); }
    .berths { display: grid; grid-template-columns: repeat(20, 1fr); gap: 3px; margin-top: 16px; }
    .berths i { aspect-ratio: 1; border-radius: 2px; background: var(--accent); }
    .berths i.person { background: var(--hair-2); }
    .berths i.you { background: var(--fg); }
    .key { margin-top: 8px; font-size: 13px; line-height: 1.5; color: var(--muted); }
    .key i { display: inline-block; width: 10px; height: 10px; margin-right: 5px; border-radius: 2px; background: var(--accent); }
    .key i.person { background: var(--hair-2); }
    .key i.you { background: var(--fg); }
    .key span { margin-right: 14px; white-space: nowrap; }
  `,
  template: `
    <p class="kicker">Try it</p>
    <p class="title">Book a Tatkal ticket at 10:00:00</p>
    <p class="intro">40 berths, 2,000 other people, and the bots. Start the clock, then press “Book now” as close after 10:00:00 as you can.</p>

    <div class="controls">
      <fieldset [disabled]="running()">
        <legend>Bots waiting for 10:00:00</legend>
        @for (option of botOptions; track option) {
          <label class="option"><input type="radio" name="tatkal-bots" [checked]="bots() === option" (change)="bots.set(option)" />{{ option ? format(option) : 'None' }}</label>
        }
      </fieldset>
      <fieldset [disabled]="running()">
        <legend>Rules</legend>
        <label class="option"><input type="checkbox" [checked]="verify()" (change)="verify.set(!verify())" />Identity checks (stop 95% of bots)</label>
        <label class="option"><input type="checkbox" [checked]="fairQueue()" (change)="fairQueue.set(!fairQueue())" />Waiting room with a random draw</label>
      </fieldset>
    </div>

    <div class="counter">
      <span class="clock" role="timer" aria-live="off">{{ clock() }}</span>
      <button type="button" (click)="press()">{{ running() ? 'Book now' : result() ? 'Try again' : 'Start the clock' }}</button>
      <p class="message" aria-live="assertive">{{ message() }}</p>
    </div>

    @if (result(); as r) {
      <div aria-live="polite">
        <p class="headline">{{ r.gotBerth ? 'Confirmed! You got a berth.' : 'Waitlisted. No berth this time.' }}</p>
        <p class="result" style="margin-top: 6px">{{ explanation() }}</p>
        <div class="berths" aria-hidden="true">
          @for (who of berthCells(); track $index) { <i [class]="who"></i> }
        </div>
        <p class="key">
          <span><i></i>Bots: {{ r.berthsToBots }}</span>
          <span><i class="person"></i>Other people: {{ r.berthsToPeople - (r.gotBerth ? 1 : 0) }}</span>
          <span><i class="you"></i>You: {{ r.gotBerth ? 1 : 0 }}</span>
        </p>
        <p class="result">{{ lesson() }}</p>
      </div>
    }
    <p class="note">An illustration, not IRCTC's system. The number of bots, reaction times and the 95% are assumptions. Your press also gets 60–140 ms of simulated network delay; the bots get 5–35 ms.</p>
  `
})
export class TatkalComponent implements OnDestroy {
  readonly botOptions = [0, 500, 5_000];
  readonly bots = signal(5_000);
  readonly verify = signal(false);
  readonly fairQueue = signal(false);
  readonly running = signal(false);
  readonly message = signal('');
  readonly result = signal<TatkalResult | null>(null);
  /** Milliseconds after 10:00:00; negative before it. */
  private readonly elapsed = signal(-COUNTDOWN_MS);
  private readonly pressedMs = signal(0);
  private opensAt = 0;
  private finishedAt = -Infinity;
  private timer?: ReturnType<typeof setInterval>;

  readonly clock = computed(() => {
    const tenths = Math.floor((OPENING + this.elapsed()) / 100);
    const seconds = Math.floor(tenths / 10);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}.${tenths % 10}`;
  });

  readonly berthCells = computed(() => {
    const r = this.result();
    if (!r) return [];
    return Array.from({ length: BERTHS }, (_, i) =>
      i < r.berthsToBots ? 'bot' : r.gotBerth && i === BERTHS - 1 ? 'you' : 'person');
  });

  readonly explanation = computed(() => {
    const r = this.result();
    if (!r) return '';
    const pressed = `You pressed ${this.format(this.pressedMs())} ms after 10:00:00`;
    const place = `number ${this.format(r.position)} of ${this.format(r.total)}`;
    if (r.soldOutMs === null) return `${pressed}, but your speed didn't matter. The draw made you ${place}.`;
    const ahead = r.botsAhead ? `, with ${this.format(r.botsAhead)} bots ahead of you` : '';
    return `${pressed} and were ${place}${ahead}. The last berth went ${this.format(r.soldOutMs)} ms after opening.`;
  });

  readonly lesson = computed(() => {
    const r = this.result();
    if (!r) return '';
    if (!this.bots()) return this.fairQueue()
      ? `Without bots, the draw gives all ${this.format(PEOPLE + 1)} people the same chance: about 2%. It can't create more berths.`
      : 'Without bots, the quickest people win. Try again with bots in the line.';
    if (this.fairQueue() && this.verify()) return 'Together the two rules work: few bots get in, and those that do gain nothing from being early. Berths are still scarce, but most go to people.';
    if (this.fairQueue()) return 'The draw removes the advantage of speed, but every bot still holds a lottery ticket. Try adding identity checks.';
    if (this.verify()) return `The checks stopped most bots, but the ${this.format(r.botsLeft)} that got through are still the fastest. Try adding the draw.`;
    return 'No person can press a button this fast. Try changing the rules instead.';
  });

  press(): void {
    const now = performance.now();
    if (!this.running()) {
      // An eager double press on "Book now" shouldn't throw the result away.
      if (now - this.finishedAt < 600) return;
      this.result.set(null);
      this.message.set('Get ready…');
      this.opensAt = now + COUNTDOWN_MS;
      this.elapsed.set(-COUNTDOWN_MS);
      this.running.set(true);
      this.timer = setInterval(() => this.tick(), 50);
      return;
    }
    const pressedMs = Math.round(now - this.opensAt);
    if (pressedMs < 0) {
      this.message.set(`Too early by ${this.format(-pressedMs)} ms. Booking isn't open yet, so press again.`);
      return;
    }
    clearInterval(this.timer);
    this.finishedAt = now;
    this.elapsed.set(pressedMs);
    this.pressedMs.set(pressedMs);
    this.running.set(false);
    this.message.set('');
    this.result.set(book(pressedMs, { bots: this.bots(), fairQueue: this.fairQueue(), verify: this.verify() }));
  }

  private tick(): void {
    const wasClosed = this.elapsed() < 0;
    this.elapsed.set(performance.now() - this.opensAt);
    if (wasClosed && this.elapsed() >= 0) this.message.set('Booking is open!');
  }

  format(value: number): string {
    return value.toLocaleString('en-US');
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }
}
