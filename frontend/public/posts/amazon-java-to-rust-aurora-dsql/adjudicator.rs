use std::collections::HashMap;

struct Transaction {
    started_at: u64,
    writes: Vec<String>,
}

#[derive(Default)]
struct Adjudicator {
    last_commit: HashMap<String, u64>,
    clock: u64,
}

impl Adjudicator {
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
}

fn main() {
    let mut adjudicator = Adjudicator::default();
    let start = adjudicator.clock; // both start together
    let asha = Transaction { started_at: start, writes: vec!["seat:12A".into()] };
    let ravi = Transaction { started_at: start, writes: vec!["seat:12A".into()] };
    println!("asha: {:?}", adjudicator.try_commit(asha));
    println!("ravi: {:?}", adjudicator.try_commit(ravi));
}
