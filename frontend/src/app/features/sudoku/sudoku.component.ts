import { Component, DestroyRef, ElementRef, HostListener, computed, inject, signal } from '@angular/core';
import { Difficulty, Grid, PEERS, conflicts, generate, solutions, toDigits } from './sudoku';

interface Board { values: Grid; notes: number[]; }
interface Game extends Board { puzzle: Grid; solution: Grid; seconds: number; hints: number; }

const SAVE_KEY = 'portfolio:sudoku:';
const BEST_KEY = 'portfolio:sudoku-best:';

@Component({
  selector: 'app-sudoku',
  standalone: true,
  template: `
    <main class="page" aria-labelledby="sudoku-title">
      <div class="top">
        <h1 id="sudoku-title">Sudoku.</h1>
        <div class="levels" role="group" aria-label="Difficulty">
          @for (level of levels; track level) {
            <button type="button" [attr.aria-pressed]="difficulty() === level" (click)="open(level)">{{ level }}</button>
          }
        </div>
        <p class="time"><span>Best {{ best() === null ? '–' : clock(best()!) }}</span><span class="now">{{ clock(game().seconds) }}</span></p>
      </div>

      <div class="board" role="grid" aria-label="Sudoku board" aria-describedby="sudoku-help">
        @for (row of nine; track row) {
          <div class="row" role="row">
            @for (column of nine; track column) {
              @let cell = row * 9 + column;
              @let value = game().values[cell];
              <button type="button" role="gridcell" [attr.data-cell]="cell"
                [class.edge-right]="column === 2 || column === 5" [class.edge-bottom]="row === 2 || row === 5"
                [class.given]="game().puzzle[cell]" [class.clash]="clashes().has(cell)"
                [class.peer]="peers().has(cell)" [class.same]="value && value === selectedValue()" [class.selected]="cell === selected()"
                [tabindex]="cell === selected() ? 0 : -1" [attr.aria-selected]="cell === selected()" [attr.aria-label]="describe(cell)"
                (click)="select(cell)" (focus)="selected.set(cell)">
                @if (value) { {{ value }} }
                @else if (game().notes[cell]) {
                  <span class="notes">@for (digit of digits; track digit) { <i>{{ noted(cell, digit) ? digit : '' }}</i> }</span>
                }
              </button>
            }
          </div>
        }
      </div>

      <div class="side">
        <div class="pad" role="group" aria-label="Numbers">
          @for (digit of digits; track digit) {
            <button type="button" [class.done]="!left()[digit]" [attr.aria-label]="digit + ', ' + left()[digit] + ' left'" (click)="enter(digit)">
              {{ digit }}<small aria-hidden="true">{{ left()[digit] || '✓' }}</small>
            </button>
          }
        </div>
        <div class="tools">
          <button type="button" [attr.aria-pressed]="noting()" (click)="noting.set(!noting())">Notes {{ noting() ? 'on' : 'off' }}</button>
          <button type="button" (click)="enter(0)">Erase</button>
          <button type="button" [disabled]="!history().length || solved()" (click)="undo()">Undo</button>
          <button type="button" [disabled]="solved()" (click)="hint()">Hint</button>
        </div>
        <p class="status" [class.win]="solved()" role="status">{{ status() }}</p>
        <button type="button" class="new" (click)="startNew()">{{ confirming() ? 'Replace this puzzle?' : 'New puzzle' }}</button>
        <p id="sudoku-help" class="help">Fill every row, column and box with 1 to 9.
          <span class="keys"><kbd>1</kbd>–<kbd>9</kbd> to fill, arrows to move, <kbd>N</kbd> for notes, <kbd>U</kbd> to undo, <kbd>Backspace</kbd> to erase.</span></p>
      </div>
    </main>
  `,
  styles: `
    :host { display: block; }
    .page { display: grid; grid-template-columns: minmax(0, 486px) minmax(0, 270px); justify-content: center; gap: 20px 40px; padding: clamp(24px, 5vh, 56px) 24px 72px; color: var(--fg); }
    .top { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 24px; }
    h1 { margin: 0; font: 400 clamp(32px, 4vw, 42px)/1.2 var(--serif); letter-spacing: -.025em; }
    p { margin: 0; }
    button { font-family: var(--sans); color: inherit; cursor: pointer; touch-action: manipulation; }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; z-index: 1; }
    button:disabled { opacity: .45; cursor: default; }
    .levels { display: flex; border: 1px solid var(--hair-2); border-radius: 6px; overflow: hidden; }
    .levels button { min-height: 40px; padding: 0 14px; font-size: 14px; text-transform: capitalize; }
    .levels button:focus-visible { outline-offset: -3px; }
    [aria-pressed='true'] { background: var(--fg); color: var(--bg); }
    .time { display: flex; gap: 18px; margin-left: auto; font: 14px/1.5 var(--mono); font-variant-numeric: tabular-nums; color: var(--muted); }
    .now { color: var(--accent-ink); }

    .board { align-self: start; aspect-ratio: 1; display: grid; grid-template-rows: repeat(9, 1fr); border: 2px solid var(--fg); border-radius: 4px; background: var(--surface-raised); user-select: none; }
    .row { display: grid; grid-template-columns: repeat(9, 1fr); min-height: 0; }
    .row button { position: relative; display: grid; place-items: center; min-width: 0; min-height: 0; padding: 0; border: 0 solid var(--hair-2); border-width: 0 1px 1px 0; font-size: clamp(19px, 5.4vw, 26px); line-height: 1; color: var(--accent); }
    .row button:last-child { border-right: 0; }
    .row:last-child button { border-bottom: 0; }
    .row .edge-right { border-right: 2px solid var(--fg); }
    .row .edge-bottom { border-bottom: 2px solid var(--fg); }
    .row .given { color: var(--fg); font-weight: 500; }
    .row .peer { background: var(--bg-2); }
    .row .same { background: color-mix(in srgb, var(--accent) 20%, var(--surface-raised)); }
    .row .selected { background: color-mix(in srgb, var(--accent) 32%, var(--surface-raised)); box-shadow: inset 0 0 0 2px var(--accent); color: var(--fg); }
    .row .clash { text-decoration: underline wavy 2px var(--accent); text-underline-offset: 3px; }
    .notes { display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); width: 100%; height: 100%; padding: 2px; }
    .notes i { display: grid; place-items: center; font: 500 clamp(9px, 2.4vw, 12px)/1 var(--sans); color: var(--muted); }

    .side { display: grid; align-content: start; gap: 14px; }
    .pad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .pad button, .tools button, .new { border: 1px solid var(--hair-2); border-radius: 6px; }
    .pad button { position: relative; min-height: 58px; font-size: 24px; background: var(--surface-raised); }
    .pad small { position: absolute; right: 7px; top: 6px; font: 11px/1 var(--mono); color: var(--muted); }
    .pad .done { color: var(--muted); background: transparent; }
    .tools { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .tools button, .new { min-height: 44px; padding: 0 8px; font-size: 14px; }
    .status { min-height: 1.6em; font-size: 15px; line-height: 1.6; color: var(--muted); }
    .status.win { color: var(--accent-ink); font-weight: 500; }
    .new { border-color: var(--accent); background: var(--accent); color: var(--surface-raised); }
    .help { font-size: 13px; line-height: 1.8; color: var(--muted); }
    .keys { display: block; }
    kbd { padding: 1px 6px; border: 1px solid var(--hair-2); border-radius: 4px; font: 11px/1.6 var(--mono); background: var(--bg-2); color: var(--fg); }
    @media (hover: hover) { .pad button:hover, .tools button:hover:not(:disabled) { border-color: var(--accent); } }
    @media (hover: none) { .keys { display: none; } }
    @media (max-width: 760px) {
      .page { grid-template-columns: minmax(0, 486px); gap: 14px; padding: 16px 16px 48px; }
      .top { gap: 8px 16px; }
      .levels { order: 1; width: 100%; }
      .levels button { flex: 1; }
      .pad { grid-template-columns: repeat(9, 1fr); gap: 4px; }
      .pad button { min-height: 52px; padding: 0 0 12px; font-size: 22px; }
      .pad small { top: auto; bottom: 5px; right: 0; left: 0; text-align: center; }
      .tools { grid-template-columns: repeat(4, 1fr); gap: 6px; }
      .tools button { font-size: 13px; padding: 0 2px; }
    }
  `
})
export class SudokuComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly levels: Difficulty[] = ['easy', 'medium', 'hard'];
  readonly nine = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  readonly digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];

  readonly difficulty = signal<Difficulty>(readLevel());
  readonly game = signal<Game>(load(this.difficulty()) ?? create(this.difficulty()));
  readonly best = signal(readBest(this.difficulty()));
  readonly selected = signal(40);
  readonly noting = signal(false);
  readonly history = signal<Board[]>([]);
  readonly confirming = signal(false);
  /** The clock waits for the first press, and stops while the tab is hidden. */
  private readonly playing = signal(false);
  private readonly newBest = signal(false);

  readonly clashes = computed(() => conflicts(this.game().values));
  readonly solved = computed(() => this.game().values.every(Boolean) && !this.clashes().size);
  readonly peers = computed(() => new Set(PEERS[this.selected()]));
  readonly selectedValue = computed(() => this.game().values[this.selected()]);
  /** How many of each digit are still to be placed. */
  readonly left = computed(() => {
    const left = new Array<number>(10).fill(9);
    for (const value of this.game().values) left[value]--;
    return left.map(count => Math.max(0, count));
  });
  readonly status = computed(() => {
    const { seconds, hints, values } = this.game();
    if (this.solved()) {
      const helped = hints ? ` with ${hints} ${hints === 1 ? 'hint' : 'hints'}` : '';
      return `Solved in ${this.clock(seconds)}${helped}.${this.newBest() ? ' That’s your best time!' : ''}`;
    }
    if (this.clashes().size) return 'Underlined numbers clash.';
    const empty = values.filter(value => !value).length;
    return `${empty} ${empty === 1 ? 'cell' : 'cells'} to go.`;
  });

  constructor() {
    const timer = setInterval(() => {
      if (!this.playing() || this.solved() || document.visibilityState === 'hidden') return;
      this.update({ seconds: this.game().seconds + 1 });
    }, 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** Each difficulty keeps its own unfinished puzzle, so switching loses nothing. */
  open(difficulty: Difficulty): void {
    if (difficulty === this.difficulty()) return;
    this.difficulty.set(difficulty);
    try { localStorage.setItem(SAVE_KEY + 'level', difficulty); } catch { /* Storage is optional. */ }
    this.begin(load(difficulty) ?? create(difficulty));
  }

  startNew(): void {
    const { values, puzzle } = this.game();
    const started = values.some((value, cell) => value !== puzzle[cell]);
    if (started && !this.solved() && !this.confirming()) { this.confirming.set(true); return; }
    this.begin(create(this.difficulty()));
  }

  select(cell: number): void {
    this.selected.set(cell);
    this.playing.set(true);
    this.confirming.set(false);
  }

  /** Puts a digit (or a note) in the selected cell; 0 erases. */
  enter(digit: number): void {
    const cell = this.selected();
    const { puzzle } = this.game();
    this.playing.set(true);
    this.confirming.set(false);
    if (puzzle[cell] || this.solved()) return;
    const values = [...this.game().values], notes = [...this.game().notes];
    if (this.noting() && digit) {
      if (values[cell]) return;
      notes[cell] ^= 1 << digit;
    } else {
      if (!digit && !values[cell] && !notes[cell]) return;
      // Entering the same number again takes it out.
      values[cell] = values[cell] === digit ? 0 : digit;
      notes[cell] = 0;
      if (values[cell]) for (const peer of PEERS[cell]) notes[peer] &= ~(1 << digit);
    }
    this.commit({ values, notes });
  }

  /** Fills the selected cell if it's empty or wrong, otherwise the first cell that is. */
  hint(): void {
    const { values, solution, notes, hints } = this.game();
    const wrong = (cell: number) => values[cell] !== solution[cell];
    const cell = wrong(this.selected()) ? this.selected() : values.findIndex((_, i) => wrong(i));
    if (cell < 0) return;
    this.select(cell);
    const nextNotes = [...notes];
    nextNotes[cell] = 0;
    for (const peer of PEERS[cell]) nextNotes[peer] &= ~(1 << solution[cell]);
    this.update({ hints: hints + 1 });
    this.commit({ values: values.map((value, i) => i === cell ? solution[cell] : value), notes: nextNotes });
  }

  undo(): void {
    const previous = this.history().at(-1);
    if (!previous || this.solved()) return;
    this.history.update(history => history.slice(0, -1));
    this.update(previous);
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    const target = event.target;
    // Only when focus is on the game or nowhere in particular, never in the search box or menu.
    if (target !== document.body && !(target instanceof Node && this.host.nativeElement.contains(target))) return;
    if (event.altKey) return;
    if (event.ctrlKey || event.metaKey) {
      if (event.key.toLowerCase() === 'z' && !event.shiftKey) { event.preventDefault(); this.undo(); }
      return;
    }
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const move = moves[event.key];
    if (move) {
      const row = Math.floor(this.selected() / 9), column = this.selected() % 9;
      this.select(((row + move[0] + 9) % 9) * 9 + (column + move[1] + 9) % 9);
      this.host.nativeElement.querySelector<HTMLElement>(`[data-cell="${this.selected()}"]`)?.focus();
    }
    else if (/^[1-9]$/.test(event.key)) this.enter(Number(event.key));
    else if (['0', 'Backspace', 'Delete'].includes(event.key)) this.enter(0);
    else if (event.key.toLowerCase() === 'n') this.noting.update(on => !on);
    else if (event.key.toLowerCase() === 'u') this.undo();
    else return;
    event.preventDefault();
  }

  describe(cell: number): string {
    const { values, puzzle, notes } = this.game();
    const content = values[cell]
      ? `${values[cell]}${puzzle[cell] ? ', given' : ''}${this.clashes().has(cell) ? ', clashes' : ''}`
      : notes[cell] ? `notes ${toDigits(notes[cell]).join(' ')}` : 'empty';
    return `Row ${Math.floor(cell / 9) + 1}, column ${cell % 9 + 1}, ${content}`;
  }

  noted(cell: number, digit: number): boolean {
    return (this.game().notes[cell] & (1 << digit)) !== 0;
  }

  clock(seconds: number): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    const minutes = Math.floor(seconds / 60);
    return minutes < 60 ? `${minutes}:${pad(seconds % 60)}` : `${Math.floor(minutes / 60)}:${pad(minutes % 60)}:${pad(seconds % 60)}`;
  }

  private begin(game: Game): void {
    this.game.set(game);
    this.best.set(readBest(this.difficulty()));
    this.history.set([]);
    this.playing.set(false);
    this.confirming.set(false);
    this.newBest.set(false);
    this.update({});
  }

  private commit(board: Board): void {
    const { values, notes } = this.game();
    this.history.update(history => [...history, { values, notes }]);
    this.update(board);
    if (!this.solved()) return;
    const { seconds, hints } = this.game(), best = this.best();
    // Times with hints don't count.
    if (hints || (best !== null && seconds >= best)) return;
    this.best.set(seconds);
    this.newBest.set(true);
    try { localStorage.setItem(BEST_KEY + this.difficulty(), String(seconds)); } catch { /* Storage is optional. */ }
  }

  private update(changes: Partial<Game>): void {
    this.game.update(game => ({ ...game, ...changes }));
    const { puzzle, values, notes, seconds, hints } = this.game();
    try { localStorage.setItem(SAVE_KEY + this.difficulty(), JSON.stringify({ puzzle, values, notes, seconds, hints })); } catch { /* Storage is optional. */ }
  }
}

function create(difficulty: Difficulty): Game {
  const { puzzle, solution } = generate(difficulty);
  return { puzzle, solution, values: [...puzzle], notes: new Array<number>(81).fill(0), seconds: 0, hints: 0 };
}

/** Restores an unfinished puzzle, ignoring anything that isn't a valid one. */
function load(difficulty: Difficulty): Game | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY + difficulty) ?? 'null') as Omit<Game, 'solution'> | null;
    if (!saved) return null;
    const { puzzle, values, notes, seconds, hints } = saved;
    const valid = (grid: unknown, max: number) => Array.isArray(grid) && grid.length === 81 && grid.every(n => Number.isInteger(n) && n >= 0 && n <= max);
    if (!valid(puzzle, 9) || !valid(values, 9) || !valid(notes, 1022) || !Number.isInteger(seconds) || !Number.isInteger(hints)) return null;
    if (puzzle.some((value, cell) => value && values[cell] !== value)) return null;
    const found = solutions(puzzle, 2);
    if (found.length !== 1 || values.every((value, cell) => value === found[0][cell])) return null;
    return { puzzle, values, notes, seconds, hints, solution: found[0] };
  } catch { return null; }
}

function readLevel(): Difficulty {
  try {
    const level = localStorage.getItem(SAVE_KEY + 'level');
    return level === 'medium' || level === 'hard' ? level : 'easy';
  } catch { return 'easy'; }
}

function readBest(difficulty: Difficulty): number | null {
  try {
    const best = Number(localStorage.getItem(BEST_KEY + difficulty) ?? NaN);
    return Number.isSafeInteger(best) && best >= 0 ? best : null;
  } catch { return null; }
}
