export const BERTHS = 40;
export const PEOPLE = 2_000;
/** Share of bots that identity checks catch before the sale. */
export const BOTS_CAUGHT = 0.95;
/** Everyone who arrives in this window enters the draw. */
export const DRAW_WINDOW_MS = 60_000;

export interface TatkalOptions {
  bots: number;
  /** Waiting room with a random order, instead of first come, first served. */
  fairQueue: boolean;
  verify: boolean;
}

export interface TatkalResult {
  position: number;
  total: number;
  gotBerth: boolean;
  botsLeft: number;
  berthsToBots: number;
  /** Includes you, when you got one. */
  berthsToPeople: number;
  /** Requests ahead of yours that came from bots. */
  botsAhead: number;
  /** When the last berth went, in ms after 10:00:00. Null in a draw, where arrival time doesn't matter. */
  soldOutMs: number | null;
}

type Who = 'bot' | 'person' | 'you';

/** `pressedMs` is how long after 10:00:00 you pressed the button. */
export function book(pressedMs: number, options: TatkalOptions, random: () => number = Math.random): TatkalResult {
  const botsLeft = options.verify ? Math.round(options.bots * (1 - BOTS_CAUGHT)) : options.bots;
  const network = () => 60 + random() * 80;
  const arrivals: { who: Who; at: number }[] = [{ who: 'you', at: pressedMs + network() }];
  // Bots fire on the dot from a nearby server; people react, find the button and press it.
  for (let i = 0; i < botsLeft; i++) arrivals.push({ who: 'bot', at: 5 + random() * 30 });
  for (let i = 0; i < PEOPLE; i++) arrivals.push({ who: 'person', at: reactionMs(random) + network() });

  const order = options.fairQueue
    ? arrivals.map(a => ({ ...a, rank: a.at <= DRAW_WINDOW_MS ? random() : a.at })).sort((a, b) => a.rank - b.rank)
    : arrivals.sort((a, b) => a.at - b.at);
  const index = order.findIndex(a => a.who === 'you');
  const berthsToBots = order.slice(0, BERTHS).filter(a => a.who === 'bot').length;
  return {
    position: index + 1,
    total: order.length,
    gotBerth: index < BERTHS,
    botsLeft,
    berthsToBots,
    berthsToPeople: BERTHS - berthsToBots,
    botsAhead: order.slice(0, index).filter(a => a.who === 'bot').length,
    soldOutMs: options.fairQueue ? null : Math.round(order[BERTHS - 1].at)
  };
}

/** Log-normal: half of people press within 1.1 s, a few much sooner, some much later. */
function reactionMs(random: () => number): number {
  const normal = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  return 1_100 * Math.exp(0.6 * normal);
}
