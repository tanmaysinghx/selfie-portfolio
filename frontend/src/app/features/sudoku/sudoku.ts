/** 81 cells, row by row; 0 is empty. */
export type Grid = number[];
export type Difficulty = 'easy' | 'medium' | 'hard';

/** Fewer starting numbers, and hard puzzles may need more than filling in the only possible number. */
const LEVELS: Record<Difficulty, { clues: number; singlesOnly: boolean }> = {
  easy: { clues: 42, singlesOnly: true },
  medium: { clues: 33, singlesOnly: true },
  hard: { clues: 27, singlesOnly: false }
};

const ALL = 0b1111111110;
const UNITS: number[][] = [];
for (let i = 0; i < 9; i++) {
  const nine = Array.from({ length: 9 }, (_, j) => j);
  UNITS.push(
    nine.map(j => i * 9 + j),
    nine.map(j => j * 9 + i),
    nine.map(j => (Math.floor(i / 3) * 3 + Math.floor(j / 3)) * 9 + (i % 3) * 3 + (j % 3))
  );
}

/** For each cell, the 20 others in its row, column and box. */
export const PEERS: number[][] = Array.from({ length: 81 }, (_, cell) =>
  [...new Set(UNITS.filter(unit => unit.includes(cell)).flat())].filter(other => other !== cell));

export interface Puzzle { puzzle: Grid; solution: Grid; }

export function generate(difficulty: Difficulty, random: () => number = Math.random): Puzzle {
  const solution = solutions(new Array<number>(81).fill(0), 1, random)[0];
  const { clues, singlesOnly } = LEVELS[difficulty];
  const puzzle = [...solution];
  let left = 81;
  // Clear cells in random order, keeping each one that the puzzle can't do without.
  for (const cell of shuffle(Array.from({ length: 81 }, (_, i) => i), random)) {
    if (left <= clues) break;
    puzzle[cell] = 0;
    if (singlesOnly ? solvableBySingles(puzzle) : solutions(puzzle, 2).length === 1) left--;
    else puzzle[cell] = solution[cell];
  }
  return { puzzle, solution };
}

/** Finds up to `limit` solutions, always branching on the cell with the fewest options. */
export function solutions(start: Grid, limit: number, random?: () => number): Grid[] {
  const found: Grid[] = [];
  const grid = [...start];
  const search = (): void => {
    let cell = -1, options = 0, fewest = 10;
    for (let i = 0; i < 81 && fewest > 1; i++) {
      if (grid[i]) continue;
      const mask = candidates(grid, i), count = bits(mask);
      if (count < fewest) { cell = i; options = mask; fewest = count; }
    }
    if (cell < 0) { found.push([...grid]); return; }
    const digits = toDigits(options);
    for (const digit of random ? shuffle(digits, random) : digits) {
      grid[cell] = digit;
      search();
      if (found.length >= limit) return;
    }
    grid[cell] = 0;
  };
  if (!conflicts(grid).size) search();
  return found;
}

/** True when it can be finished by only ever placing a number that has one possible place, so never guessing. */
export function solvableBySingles(start: Grid): boolean {
  const grid = [...start];
  for (let progress = true; progress;) {
    progress = false;
    for (let i = 0; i < 81; i++) {
      if (grid[i]) continue;
      const mask = candidates(grid, i);
      if (bits(mask) === 1) { grid[i] = toDigits(mask)[0]; progress = true; }
    }
    for (const unit of UNITS) {
      for (let digit = 1; digit <= 9; digit++) {
        if (unit.some(i => grid[i] === digit)) continue;
        const places = unit.filter(i => !grid[i] && candidates(grid, i) & (1 << digit));
        if (places.length === 1) { grid[places[0]] = digit; progress = true; }
      }
    }
  }
  return grid.every(Boolean);
}

/** Cells whose number appears again in the same row, column or box. */
export function conflicts(grid: Grid): Set<number> {
  return new Set(grid.flatMap((digit, cell) => digit && PEERS[cell].some(peer => grid[peer] === digit) ? [cell] : []));
}

/** Notes and candidates are bitmasks: bit 5 set means "could be a 5". */
export function toDigits(mask: number): number[] {
  return [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(digit => mask & (1 << digit));
}

function candidates(grid: Grid, cell: number): number {
  let mask = ALL;
  for (const peer of PEERS[cell]) mask &= ~(1 << grid[peer]);
  return mask;
}

function bits(mask: number): number {
  let count = 0;
  for (; mask; mask &= mask - 1) count++;
  return count;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
