// A small model of a cache in front of a database, stepped in 10 ms ticks around the moment the entries expire.
export const REQUESTS_PER_SECOND = 50_000;
export const DB_CAPACITY = 1_000;
export const DB_LATENCY_MS = 40;
export const TIMEOUT_MS = 1_000;
export const SERVERS = 10;
export const TTL_MS = 60_000;
export const START_MS = 52_000;
export const END_MS = 68_000;
export const BIN_MS = 250;
const TICK_MS = 10;

export interface StampedeOptions {
  keys: number;
  /** Spread each TTL by ±10%. */
  jitter: boolean;
  /** One rebuild per key per app server; everyone else on that server waits for it. */
  singleFlight: boolean;
  /** Serve the old value while one background query refreshes it. */
  stale: boolean;
}

export interface StampedeResult {
  /** Database queries per second, for each BIN_MS slice. */
  rate: number[];
  queries: number;
  failed: number;
  peak: number;
}

interface Query { key: number; server: number; at: number; done: number; waiting: number; expired: boolean; }

export function runStampede(options: StampedeOptions, random: () => number = Math.random): StampedeResult {
  const { keys, jitter, singleFlight, stale } = options;
  const expires = Array.from({ length: keys }, () => TTL_MS * (jitter ? 0.9 + random() * 0.2 : 1));
  const refreshing = new Set<number>();
  const inFlight = new Map<number, Query>();
  const queue: Query[] = [];
  const bins = new Array<number>((END_MS - START_MS) / BIN_MS).fill(0);
  let dbFreeAt = 0, nextDone = 0, nextTimeout = 0, failed = 0;

  const send = (key: number, server: number, at: number, waiting: number): Query => {
    // First come, first served: the database starts one query per millisecond.
    const start = Math.max(at, dbFreeAt);
    dbFreeAt = start + 1000 / DB_CAPACITY;
    const query = { key, server, at, done: start + DB_LATENCY_MS, waiting, expired: false };
    queue.push(query);
    bins[Math.floor((at - START_MS) / BIN_MS)]++;
    return query;
  };

  // Runs on past END_MS (without new requests) so queries still in the queue are counted too.
  for (let now = START_MS; now < END_MS || nextDone < queue.length; now += TICK_MS) {
    for (; nextDone < queue.length && queue[nextDone].done <= now; nextDone++) {
      const query = queue[nextDone];
      // The database finishes abandoned queries too, but nobody is left to store the answer.
      if (query.done - query.at > TIMEOUT_MS) continue;
      expires[query.key] = query.done + TTL_MS;
      refreshing.delete(query.key);
      inFlight.delete(query.key * SERVERS + query.server);
    }
    for (; nextTimeout < queue.length && queue[nextTimeout].at + TIMEOUT_MS <= now; nextTimeout++) {
      const query = queue[nextTimeout];
      if (query.done - query.at <= TIMEOUT_MS) continue;
      failed += query.waiting;
      const id = query.key * SERVERS + query.server;
      if (inFlight.get(id) === query) inFlight.delete(id);
    }
    if (now >= END_MS) continue;

    for (let i = 0; i < REQUESTS_PER_SECOND * TICK_MS / 1000; i++) {
      const key = Math.floor(random() * keys);
      if (now < expires[key]) continue;
      if (stale) {
        if (!refreshing.has(key)) { refreshing.add(key); send(key, 0, now, 0); }
        continue;
      }
      if (!singleFlight) { send(key, 0, now, 1); continue; }
      const server = Math.floor(random() * SERVERS);
      const id = key * SERVERS + server;
      const existing = inFlight.get(id);
      if (existing) existing.waiting++;
      else inFlight.set(id, send(key, server, now, 1));
    }
  }

  const rate = bins.map(count => count * 1000 / BIN_MS);
  return { rate, queries: queue.length, failed, peak: Math.max(...rate) };
}
