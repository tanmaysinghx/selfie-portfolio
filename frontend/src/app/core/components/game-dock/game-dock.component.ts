import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { GAMES } from './games';

/** Floating pixel-art icons that open the games. */
@Component({
  selector: 'app-game-dock',
  standalone: true,
  imports: [RouterLink],
  template: `
    @if (visible()) {
      <nav class="dock" aria-label="Games">
        @for (game of games; track game.href) {
          <a class="game" [class.flat]="!game.ground" [routerLink]="game.href" [attr.aria-label]="'Play ' + game.name">
            <span class="bubble" aria-hidden="true">{{ game.invite }}</span>
            <svg [attr.viewBox]="'0 0 ' + game.size[0] + ' ' + game.size[1]" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">
              <path [attr.d]="game.body" />
              <path class="frame-a" [attr.d]="game.frames[0]" />
              <path class="frame-b" [attr.d]="game.frames[1]" />
              @if (game.eye) { <path class="eye" [attr.d]="game.eye" fill="var(--bg)" /> }
              @if (game.detail) { <path [attr.d]="game.detail" fill="var(--bg)" /> }
            </svg>
            @if (game.ground) { <span class="ground" aria-hidden="true"></span> }
          </a>
        }
      </nav>
    }
  `,
  styles: `
    .dock { position: fixed; right: 24px; bottom: max(24px, env(safe-area-inset-bottom)); z-index: 35; display: flex; flex-direction: column; gap: 12px; }
    .game {
      position: relative; display: grid; place-items: center; width: 60px; height: 60px; border-radius: 50%;
      border: 1px solid var(--hair-2); background: var(--bg); color: var(--fg);
      box-shadow: 0 8px 22px -12px rgba(26, 24, 22, 0.45); transition: color 0.15s, border-color 0.15s;
    }
    .game:hover, .game:focus-visible { color: var(--accent); border-color: var(--accent); }
    .game:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
    svg { width: 30px; height: 32px; margin-top: -4px; animation: idle-hop 7s ease-out infinite; }
    .flat svg { width: 26px; height: 26px; margin-top: 0; animation-delay: 3s; }
    .frame-b { visibility: hidden; }
    .eye { transform-box: fill-box; transform-origin: center; animation: blink 4.5s infinite; }
    .ground { position: absolute; left: 13px; right: 13px; bottom: 12px; height: 2px; background: repeating-linear-gradient(90deg, currentColor 0 7px, transparent 7px 11px); opacity: 0.45; }

    .flat:is(:hover, :focus-visible) :is(.frame-a, .frame-b) { animation-duration: 0.7s !important; }
    .game:hover svg, .game:focus-visible svg { animation: none; }
    .game:is(:hover, :focus-visible) .frame-a { animation: step-a 0.24s steps(1) infinite; }
    .game:is(:hover, :focus-visible) .frame-b { animation: step-b 0.24s steps(1) infinite; }
    .game:is(:hover, :focus-visible) .ground { animation: run 0.24s linear infinite; }

    .bubble {
      position: absolute; right: calc(100% + 12px); padding: 8px 12px; border-radius: 8px 8px 0 8px;
      background: var(--fg); color: var(--bg); font: 500 12px/1.2 var(--mono); white-space: nowrap;
      opacity: 0; transform: translateX(6px) scale(0.95); transform-origin: right; transition: opacity 0.15s, transform 0.15s; pointer-events: none;
    }
    .game:is(:hover, :focus-visible) .bubble { opacity: 1; transform: none; }

    @keyframes idle-hop { 0%, 88%, 100% { transform: none; } 93% { transform: translateY(-9px); } }
    @keyframes blink { 0%, 94%, 100% { transform: none; } 97% { transform: scaleY(0.1); } }
    @keyframes step-a { 0% { visibility: visible; } 50% { visibility: hidden; } }
    @keyframes step-b { 0% { visibility: hidden; } 50% { visibility: visible; } }
    @keyframes run { to { background-position-x: -11px; } }
    @media (max-width: 639px) { .dock { right: 16px; bottom: max(16px, env(safe-area-inset-bottom)); } .game { width: 52px; height: 52px; } svg { width: 26px; height: 28px; } .flat svg { width: 23px; height: 23px; } .ground { bottom: 10px; } }
    @media (prefers-reduced-motion: reduce) { svg, .eye, .game .frame-a, .game .frame-b, .game .ground { animation: none !important; } }
    @media print { .dock { display: none; } }
  `
})
export class GameDockComponent {
  private readonly router = inject(Router);
  readonly games = GAMES;
  private readonly path = toSignal(
    this.router.events.pipe(filter(event => event instanceof NavigationEnd), map(() => this.router.url)),
    { initialValue: this.router.url }
  );
  /** Out of the way inside a game, in the admin area, and on articles, which have their own floating controls. */
  readonly visible = computed(() => {
    const path = this.path().split(/[?#]/)[0];
    return !/^\/(admin|blog\/.+)/.test(path) && !GAMES.some(game => game.href === path);
  });
}
