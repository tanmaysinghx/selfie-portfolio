import { Difficulty, conflicts, generate, solutions, solvableBySingles, toDigits } from './sudoku';

describe('Sudoku', () => {
  it.each<[Difficulty, number]>([['easy', 42], ['medium', 33], ['hard', 27]])('makes %s puzzles with exactly one solution', (difficulty, clues) => {
    for (let i = 0; i < 5; i++) {
      const { puzzle, solution } = generate(difficulty);
      expect(solution.every(Boolean)).toBe(true);
      expect(conflicts(solution).size).toBe(0);
      expect(solutions(puzzle, 2)).toEqual([solution]);
      // Now and then no more cells can go without breaking the puzzle, so allow a few extra.
      const given = puzzle.filter(Boolean).length;
      expect(given).toBeGreaterThanOrEqual(clues);
      expect(given).toBeLessThanOrEqual(clues + 4);
      if (difficulty !== 'hard') expect(solvableBySingles(puzzle)).toBe(true);
    }
  });

  it('marks both cells of a clash in a row, column or box', () => {
    const grid = new Array<number>(81).fill(0);
    grid[0] = grid[8] = 4;
    grid[30] = grid[40] = 7;
    grid[80] = 4;
    expect([...conflicts(grid)].sort((a, b) => a - b)).toEqual([0, 8, 30, 40, 80]);
    expect(solutions(grid, 1)).toEqual([]);
  });

  it('reads notes from a bitmask', () => expect(toDigits((1 << 2) | (1 << 9))).toEqual([2, 9]));
});
