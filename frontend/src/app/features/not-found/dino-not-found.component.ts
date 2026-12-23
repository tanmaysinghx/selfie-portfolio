import { Component, DestroyRef, ElementRef, HostListener, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { PageLayoutService } from '../../core/services/page-layout.service';
import { DinoRun } from './dino-run';

const BEST_KEY = 'portfolio:dino-best';
/** Ignore input briefly after a crash, so a late jump doesn't skip the score. */
const RESTART_DELAY_MS = 400;

@Component({
  selector: 'app-dino-not-found',
  standalone: true,
  template: `
    <main class="dino-page" [class.standalone]="standalone" aria-labelledby="dino-title">
      <div class="dino-content">
        <div class="scoreboard" aria-label="Game score">
          <span>HI {{ format(best()) }}</span>
          <span>{{ format(scene().score) }}</span>
        </div>

        <div #runway class="runway" role="button" tabindex="0"
          aria-label="Dinosaur game. Press Space or Enter, or tap, to start, jump, or restart. Press P to pause."
          aria-describedby="game-controls"
          (pointerdown)="onPointerDown($event)" (click)="onClick($event)" (keydown.enter)="$event.preventDefault(); act()">
          <svg [attr.viewBox]="'0 0 ' + scene().width + ' 200'" aria-hidden="true" focusable="false">
            <g class="clouds" fill="none" stroke="currentColor" stroke-width="1.2">
              <path [attr.transform]="'translate(' + cloudX(0) + ',48)'" d="M0 12h48M8 12V8h8V3h15v5h9v4" />
              <path [attr.transform]="'translate(' + cloudX(250) + ',82)'" d="M0 12h38M6 12V7h8V2h12v5h7v5" />
            </g>
            <path [attr.d]="'M0 164H' + scene().width" stroke="currentColor" stroke-width="1" />
            <path [attr.d]="'M0 172H' + scene().width" stroke="currentColor" stroke-width="1"
              stroke-dasharray="5 23 2 31" [attr.stroke-dashoffset]="scene().distance" class="ground-grain" />

            <g [attr.transform]="'translate(42,' + (116 - scene().lift) + ')'" fill="currentColor" shape-rendering="crispEdges">
              <path d="M18 0h26v20H30v7H22v11H10v-4H6v-6H2V16h4v8h6v-6h6z" />
              <path d="M26 26h10v8h-4v-4h-6z" />
              <path [attr.d]="scene().stride ? 'M10 34h7v8h-8v-4h1zM22 34h6v10h5v4H22z' : 'M10 34h7v14H8v-4h2zM22 34h6v6h5v4H22z'" />
              @if (scene().status === 'over') {
                <path d="m34 5 6 6m0-6-6 6" stroke="var(--bg)" stroke-width="2" />
              } @else {
                <rect x="35" y="5" width="4" height="4" fill="var(--bg)" />
              }
              <path d="M32 15h12" stroke="var(--bg)" stroke-width="2" />
            </g>

            @for (cactus of scene().obstacles; track cactus.id) {
              <g [attr.transform]="'translate(' + cactus.x + ',' + (164 - cactus.height) + ') scale(' + (cactus.width / 32) + ',' + (cactus.height / 50) + ')'"
                fill="var(--accent)" shape-rendering="crispEdges">
                <path d="M13 0h7v50h-7V31H4v-5H0V10h6v15h7V0zm7 20h6V8h6v17h-5v2h-7z" />
              </g>
            }

            @if (scene().status !== 'running') {
              <text [attr.x]="scene().width / 2" y="91" text-anchor="middle" class="game-prompt">
                {{ scene().status === 'over' ? 'GAME OVER' : scene().status === 'paused' ? 'PAUSED' : 'PRESS SPACE' }}
              </text>
              @if (scene().status === 'over' || scene().status === 'paused') {
                <text [attr.x]="scene().width / 2" y="114" text-anchor="middle" class="game-subprompt">
                  {{ scene().status === 'over' ? 'Space or tap to try again' : 'Space or tap to continue' }}
                </text>
              }
            }
          </svg>
        </div>

        @if (standalone) {
          <h1 id="dino-title">Dino run.</h1>
          <p class="description">Jump the cacti. It gets faster the longer you last.</p>
        } @else {
          <h1 id="dino-title">This page ran away.</h1>
          <p class="description">There’s nothing at this address. There is a dinosaur, though.</p>
        }
        <p id="game-controls" class="controls"><kbd>Space</kbd> or <kbd>↑</kbd> to jump <span>·</span> <kbd>P</kbd> to pause <span>·</span> Tap to play</p>
        @if (!standalone) { <p class="error-code">404 · PAGE NOT FOUND</p> }
        <p class="sr-only" role="status" aria-live="polite">{{ announcement() }}</p>
      </div>
    </main>
  `,
  styles: `
    :host { display: block; }
    .dino-page { min-height: 100dvh; padding: clamp(56px, 15vh, 150px) 24px 48px; background: var(--bg); color: var(--fg); }
    .dino-page.standalone { min-height: 0; padding-block: clamp(32px, 9vh, 90px) 80px; }
    .dino-content { max-width: 720px; margin-inline: auto; }
    .scoreboard { display: flex; justify-content: flex-end; gap: 24px; font: 13px/1.5 var(--mono); letter-spacing: 0.12em; font-variant-numeric: tabular-nums; }
    .scoreboard span:first-child { color: var(--muted); }
    .scoreboard span:last-child { color: var(--accent-ink); }
    .runway { width: 100%; margin-top: 10px; cursor: pointer; touch-action: none; user-select: none; border-radius: 4px; -webkit-tap-highlight-color: transparent; }
    .runway:focus-visible { outline: 2px dashed var(--accent); outline-offset: 6px; }
    svg { display: block; width: 100%; height: 200px; }
    .clouds { color: var(--hair-2); }
    .ground-grain { opacity: .5; }
    .game-prompt { fill: currentColor; font: 500 14px var(--mono); letter-spacing: .16em; }
    .game-subprompt { fill: var(--muted); font: 11px var(--mono); }
    h1 { margin: 28px 0 14px; font: 400 clamp(32px, 4vw, 42px)/1.2 var(--serif); letter-spacing: -.025em; }
    .description { margin: 0; font-size: 15px; line-height: 1.8; color: var(--muted); }
    .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 24px 0 0; font-size: 12px; color: var(--muted); line-height: 1.8; }
    .controls > span { margin-inline: 4px; color: var(--hair-2); }
    kbd { padding: 1px 7px; border: 1px solid var(--hair-2); border-bottom-width: 2px; border-radius: 4px; font: 11px/1.8 var(--mono); background: var(--bg-2); color: var(--fg); }
    .error-code { margin: 28px 0 0; font: 10px/1.6 var(--mono); letter-spacing: .09em; color: var(--accent-ink); }
    @media (max-width: 480px) { .dino-page { padding-inline: 20px; } .controls { gap: 6px; } }
  `
})
export class DinoNotFoundComponent {
  private readonly layout = inject(PageLayoutService);
  private readonly destroyRef = inject(DestroyRef);
  /** True on /play, opened from the menu; false when standing in for a missing page. */
  readonly standalone = inject(ActivatedRoute, { optional: true })?.snapshot.data['game'] === true;
  private crashedAt = -Infinity;
  private readonly runway = viewChild<ElementRef<HTMLElement>>('runway');
  private readonly game = new DinoRun();
  private frame: number | null = null;
  private previousTime: number | null = null;
  private resizeObserver?: ResizeObserver;

  readonly scene = signal(this.game.snapshot());
  readonly best = signal(readBest());
  readonly announcement = computed(() => {
    const scene = this.scene();
    if (scene.status === 'over') return `Game over. Score ${scene.score}. Press Space or tap to restart.`;
    if (scene.status === 'paused') return 'Game paused. Press Space or tap to continue.';
    return scene.status === 'running' ? 'Game started. Space or tap to jump. P to pause.' : 'Press Space or tap the dinosaur to start.';
  });

  constructor() {
    if (!this.standalone) inject(Title).setTitle('Page not found · Tanmay Singh');
    afterNextRender(() => {
      this.layout.immersive.set(!this.standalone);
      const element = this.runway()?.nativeElement;
      if (!element) return;
      this.resize(element.getBoundingClientRect().width || 680);
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(entries => this.resize(entries[0].contentRect.width));
        this.resizeObserver.observe(element);
      }
    });
    this.destroyRef.onDestroy(() => {
      this.stopFrames();
      this.resizeObserver?.disconnect();
      this.layout.immersive.set(false);
    });
  }

  format(score: number): string { return String(score).padStart(5, '0'); }

  cloudX(offset: number): number {
    const scene = this.scene();
    return scene.width - ((scene.distance * 0.12 + 100 + offset) % (scene.width + 70));
  }

  /** Jump on press. Waiting for `click` would delay every tap until the finger lifts. */
  onPointerDown(event: PointerEvent): void {
    if (event.button === 0) this.act();
  }

  /** Assistive technology sends a click with no pointer press; real presses were handled above. */
  onClick(event: MouseEvent): void {
    if (event.detail === 0) this.act();
  }

  act(): void {
    if (this.game.status === 'over' && performance.now() - this.crashedAt < RESTART_DELAY_MS) return;
    if (this.game.status === 'ready' || this.game.status === 'over') this.game.start();
    else if (this.game.status === 'paused') this.game.resume();
    else this.game.jump();
    this.scene.set(this.game.snapshot());
    if (this.frame === null) {
      this.previousTime = null;
      this.frame = requestAnimationFrame(time => this.tick(time));
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    // Space on a focused menu link or button belongs to that control, not the game.
    if (event.target instanceof Element && event.target.closest('a, button, dialog, [role="dialog"]')) return;
    if (event.code === 'Space' || event.key === ' ' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.act();
    } else if (event.key.toLowerCase() === 'p' || event.key === 'Escape') {
      if (this.game.status === 'running') { event.preventDefault(); this.pause(); }
      else if (this.game.status === 'paused' && event.key.toLowerCase() === 'p') { event.preventDefault(); this.act(); }
    }
  }

  @HostListener('window:blur')
  pause(): void {
    this.game.pause();
    this.stopFrames();
    this.scene.set(this.game.snapshot());
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') this.pause();
  }

  private resize(width: number): void {
    this.game.resize(width);
    this.scene.set(this.game.snapshot());
  }

  private tick(time: number): void {
    this.frame = null;
    if (this.game.status !== 'running') return;
    if (this.previousTime !== null) this.game.advance((time - this.previousTime) / 1000);
    this.previousTime = time;
    const scene = this.game.snapshot();
    this.scene.set(scene);
    if (scene.status === 'over') {
      this.crashedAt = performance.now();
      if (this.game.score > this.best()) {
        this.best.set(this.game.score);
        try { localStorage.setItem(BEST_KEY, String(this.game.score)); } catch { /* Storage is optional. */ }
      }
      return;
    }
    this.frame = requestAnimationFrame(next => this.tick(next));
  }

  private stopFrames(): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.previousTime = null;
  }
}

function readBest(): number {
  try {
    const best = Number(localStorage.getItem(BEST_KEY));
    return Number.isSafeInteger(best) && best >= 0 ? best : 0;
  } catch { return 0; }
}
