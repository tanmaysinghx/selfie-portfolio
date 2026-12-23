import { TestBed } from '@angular/core/testing';
import { SudokuComponent } from './sudoku.component';

describe('Sudoku page', () => {
  beforeEach(() => localStorage.clear());
  const setup = () => {
    const fixture = TestBed.createComponent(SudokuComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    const empty = () => page.game().values.findIndex(value => !value);
    return { fixture, page, empty, root: fixture.nativeElement as HTMLElement };
  };

  it('never changes a given number, and undoes entries', () => {
    const { page, empty } = setup();
    const given = page.game().puzzle.findIndex(Boolean), before = page.game().values;
    page.select(given);
    page.enter(before[given] % 9 + 1);
    expect(page.game().values).toEqual(before);
    page.select(empty());
    page.enter(5);
    expect(page.game().values).not.toEqual(before);
    page.undo();
    expect(page.game().values).toEqual(before);
  });

  it('keeps notes and clears them from neighbours when the number is placed', () => {
    const { page, empty } = setup();
    const first = empty(), digit = page.game().solution[first];
    const neighbour = page.game().values.findIndex((value, i) => !value && i !== first && (Math.floor(i / 9) === Math.floor(first / 9) || i % 9 === first % 9));
    page.noting.set(true);
    page.select(neighbour);
    page.enter(digit);
    expect(page.describe(neighbour)).toContain(`notes ${digit}`);
    page.noting.set(false);
    page.select(first);
    page.enter(digit);
    expect(page.game().notes[neighbour]).toBe(0);
  });

  it('recognises a solved board, records the best time, and not one with hints', () => {
    const { page } = setup();
    const finish = () => page.game().solution.forEach((digit, cell) => { if (!page.game().values[cell]) { page.select(cell); page.enter(digit); } });
    finish();
    expect(page.solved()).toBe(true);
    expect(page.best()).toBe(0);
    localStorage.clear();
    page.best.set(null);
    page.startNew();
    expect(page.solved()).toBe(false);
    page.hint();
    finish();
    expect(page.solved()).toBe(true);
    expect(page.status()).toContain('with 1 hint');
    expect(page.best()).toBeNull();
  });

  it('restores an unfinished puzzle, and ignores broken saves', () => {
    const { page, empty } = setup();
    page.select(empty());
    page.enter(3);
    const values = page.game().values;
    expect(setup().page.game().values).toEqual(values);
    localStorage.setItem('portfolio:sudoku:easy', '{"puzzle":[1]}');
    expect(setup().page.game().values).toHaveLength(81);
  });

  it('asks before replacing a puzzle in progress', () => {
    const { page, empty } = setup();
    page.select(empty());
    page.enter(3);
    const puzzle = page.game().puzzle;
    page.startNew();
    expect(page.game().puzzle).toBe(puzzle);
    page.startNew();
    expect(page.game().puzzle).not.toBe(puzzle);
  });

  it('has one tab stop on the board and moves it with the arrow keys', () => {
    const { fixture, page, root } = setup();
    document.body.append(root);
    page.select(0);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(page.selected()).toBe(8);
    expect(root.querySelectorAll('[role=gridcell][tabindex="0"]')).toHaveLength(1);
    root.remove();
  });
});
