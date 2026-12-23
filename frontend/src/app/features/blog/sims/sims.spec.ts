import { chanceOfPause, isSlow, percentileMs, rollDice } from './fan-out.model';
import { DB_CAPACITY, StampedeOptions, runStampede } from './stampede.model';
import { BERTHS, PEOPLE, book } from './tatkal.model';

/** Small seeded generator, so every run of these tests sees the same numbers. */
function seeded(seed = 1): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Fan-out simulation', () => {
  it('matches the table in the post', () => {
    const row = (n: number) => { const c = chanceOfPause(n, 0.01); return [+(c * 100).toFixed(1), percentileMs(50, c), percentileMs(99, c)]; };
    expect(row(1)).toEqual([1, 1, 1]);
    expect(row(10)).toEqual([9.6, 1, 100]);
    expect(row(40)).toEqual([33.1, 1, 100]);
    expect(row(100)).toEqual([63.4, 100, 100]);
  });

  it('never makes a slow request fast again when machines are added', () => {
    for (const rolls of rollDice(seeded())) {
      for (let n = 1; n < 100; n++) if (isSlow(rolls, n, 0.01)) expect(isSlow(rolls, n + 1, 0.01)).toBe(true);
    }
  });
});

describe('Cache stampede simulation', () => {
  const run = (options: Partial<StampedeOptions>) =>
    runStampede({ keys: 100, jitter: false, singleFlight: false, stale: false, ...options }, seeded());

  it('overloads the database and fails readers without protection', () => {
    const none = run({});
    expect(none.peak).toBeGreaterThan(DB_CAPACITY * 5);
    expect(none.failed).toBeGreaterThan(1000);
  });

  it('jitter saves many keys, but not a single hot one', () => {
    expect(run({ jitter: true }).failed).toBe(0);
    expect(run({ jitter: true }).peak).toBeLessThan(DB_CAPACITY);
    expect(run({ keys: 1, jitter: true }).peak).toBeGreaterThan(DB_CAPACITY);
  });

  it('single-flight allows one query per server, stale-while-revalidate one in total', () => {
    expect(run({ keys: 1, singleFlight: true }).queries).toBe(10);
    expect(run({ keys: 1, stale: true }).queries).toBe(1);
    expect(run({ stale: true }).queries).toBe(100);
    expect(run({ stale: true }).failed).toBe(0);
  });
});

describe('Tatkal simulation', () => {
  const options = { bots: 5000, fairQueue: false, verify: false };

  it('gives bots every berth when the fastest win, even if most bots are caught', () => {
    expect(book(200, options, seeded()).berthsToBots).toBe(BERTHS);
    expect(book(200, { ...options, verify: true }, seeded()).berthsToBots).toBe(BERTHS);
  });

  it('needs both a draw and identity checks to give people most berths', () => {
    expect(book(200, { ...options, fairQueue: true }, seeded()).berthsToPeople).toBeLessThan(BERTHS / 2);
    expect(book(200, { ...options, fairQueue: true, verify: true }, seeded()).berthsToPeople).toBeGreaterThan(BERTHS * 0.7);
  });

  it('lets a fast person win when there are no bots', () => {
    const fast = book(50, { ...options, bots: 0 }, seeded());
    expect(fast.gotBerth).toBe(true);
    expect(fast.total).toBe(PEOPLE + 1);
    expect(book(20_000, { ...options, bots: 0 }, seeded()).gotBerth).toBe(false);
  });
});
