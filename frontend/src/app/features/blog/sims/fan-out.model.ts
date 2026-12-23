export const MAX_MACHINES = 100;
export const REQUESTS = 100;
export const NORMAL_MS = 1;
export const PAUSED_MS = 100;

/** Chance that at least one of `machines` is paused: 1 - (1 - p)^n. */
export function chanceOfPause(machines: number, pauseChance: number): number {
  return 1 - (1 - pauseChance) ** machines;
}

/** A request is as slow as its slowest machine, so a percentile is slow once enough requests meet a pause. */
export function percentileMs(percentile: number, slowShare: number): number {
  // The tolerance keeps 1 machine at 1% exactly on the p99 boundary, despite floating point.
  return slowShare > 1 - percentile / 100 + 1e-9 ? PAUSED_MS : NORMAL_MS;
}

/** One dice roll per machine per request. Kept while the slider moves, so adding a machine only ever adds its own pauses. */
export function rollDice(random: () => number = Math.random): number[][] {
  return Array.from({ length: REQUESTS }, () => Array.from({ length: MAX_MACHINES }, random));
}

export function isSlow(rolls: number[], machines: number, pauseChance: number): boolean {
  return rolls.slice(0, machines).some(roll => roll < pauseChance);
}
