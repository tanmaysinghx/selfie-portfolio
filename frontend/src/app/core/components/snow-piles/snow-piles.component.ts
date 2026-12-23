import { Component, DestroyRef, ElementRef, afterNextRender, inject, viewChild } from '@angular/core';
import { Point, SnowPile } from './snow-pile';

const EDGES = '.primary-cta, .experience-card, .project-detail, .cert, .continue-card, .list-controls .search, .topic-filter, .comment-submit';
const LETTERS = '.identity-button > span';
const SETTLE_EVERY_MS = 250;

interface Grain extends Point { vx: number; vy: number; radius: number; life: number; }

/** Lets snow gather on buttons, cards and the hero words. Moving the pointer through it brushes it off. */
@Component({
  selector: 'app-snow-piles',
  standalone: true,
  template: `<canvas #grains aria-hidden="true"></canvas>`,
  styles: `
    canvas { position: fixed; inset: 0; z-index: 45; width: 100%; height: 100%; pointer-events: none; }
  `
})
export class SnowPilesComponent {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('grains');
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => this.start());
  }

  private start(): void {
    const context = window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches
      ? this.canvas().nativeElement.getContext('2d') : null;
    if (!context) return;

    const piles = new Map<Element, SnowPile>();
    const visibility = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const pile = piles.get(entry.target);
        if (!pile) continue;
        pile.visible = entry.isIntersecting;
        if (pile.visible) pile.settle(performance.now());
      }
    }, { rootMargin: '40px' });
    const sizes = new ResizeObserver(entries => {
      for (const entry of entries) {
        const pile = piles.get(entry.target);
        pile?.measure();
        if (pile?.visible) pile.settle(performance.now());
      }
    });

    const scan = () => {
      for (const [host, pile] of piles) {
        if (!host.isConnected) {
          visibility.unobserve(host);
          sizes.unobserve(host);
          piles.delete(host);
        } else if (!pile.canvas.isConnected) {
          pile.attach();
        }
      }
      document.querySelectorAll<HTMLElement>(`${EDGES}, ${LETTERS}`).forEach(host => {
        if (piles.has(host)) return;
        const text = host.matches(LETTERS);
        const depth = text ? 8 : host.offsetHeight < 80 ? 9 : 14;
        piles.set(host, new SnowPile(host, { depth, text }, performance.now()));
        visibility.observe(host);
        sizes.observe(host);
      });
    };
    let scanTimer = 0;
    const pageChanges = new MutationObserver(() => {
      clearTimeout(scanTimer);
      scanTimer = window.setTimeout(scan, 200);
    });
    scan();
    pageChanges.observe(document.body, { childList: true, subtree: true });
    // Letter shapes change when the web font replaces the fallback.
    void document.fonts?.ready.then(() => piles.forEach(pile => pile.measure()));

    const settling = window.setInterval(() => {
      if (document.hidden) return;
      const now = performance.now();
      piles.forEach(pile => { if (pile.visible) pile.settle(now); });
    }, SETTLE_EVERY_MS);

    let grains: Grain[] = [];
    let pointer: Point | null = null;
    let brushedFrom: Point | null = null;
    let frame = 0;
    let previous = 0;

    const animate = (now: number) => {
      frame = 0;
      if (pointer) {
        const to = pointer;
        const from = brushedFrom ?? to;
        piles.forEach(pile => {
          if (!pile.visible) return;
          for (const { x, y } of pile.brush(from, to)) {
            if (grains.length > 240) break;
            grains.push({
              x, y,
              vx: Math.max(-90, Math.min(90, (to.x - from.x) * 2)) + (Math.random() - 0.5) * 70,
              vy: -20 - Math.random() * 60,
              radius: 0.8 + Math.random() * 1.8,
              life: 1
            });
          }
        });
        brushedFrom = to;
        pointer = null;
      }

      const seconds = Math.min((now - previous) / 1000, 0.05);
      previous = now;
      sizeCanvas(context);
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      context.fillStyle = '#8fb3d1';
      for (const grain of grains) {
        grain.vy += 320 * seconds;
        grain.x += grain.vx * seconds;
        grain.y += grain.vy * seconds;
        grain.life -= seconds * 1.1;
        context.globalAlpha = Math.max(0, grain.life) * 0.85;
        context.beginPath();
        context.arc(grain.x, grain.y, grain.radius, 0, Math.PI * 2);
        context.fill();
      }
      grains = grains.filter(grain => grain.life > 0);
      if (grains.length) frame = requestAnimationFrame(animate);
    };

    const onPointer = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
      frame ||= requestAnimationFrame(animate);
    };
    // Without this, coming back into the window would sweep a line from where the pointer left.
    const onLeave = () => { pointer = brushedFrom = null; };
    const onDown = (event: PointerEvent) => { brushedFrom = null; onPointer(event); };
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);

    this.destroyRef.onDestroy(() => {
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onDown);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      clearInterval(settling);
      clearTimeout(scanTimer);
      cancelAnimationFrame(frame);
      pageChanges.disconnect();
      visibility.disconnect();
      sizes.disconnect();
      piles.forEach(pile => pile.detach());
    });
  }
}

/** Matches the canvas to the window. Assigning a canvas size clears it, so only do it on change. */
function sizeCanvas(context: CanvasRenderingContext2D): void {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(window.innerWidth * ratio);
  const height = Math.round(window.innerHeight * ratio);
  if (context.canvas.width === width && context.canvas.height === height) return;
  context.canvas.width = width;
  context.canvas.height = height;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
}
