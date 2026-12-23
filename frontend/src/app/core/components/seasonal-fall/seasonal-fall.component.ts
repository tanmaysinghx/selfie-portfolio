import { Component, DestroyRef, ElementRef, afterNextRender, inject, input, viewChild } from '@angular/core';

interface Flake { x: number; y: number; radius: number; speed: number; sway: number; phase: number; alpha: number; color: string; }

const SNOW = ['#7fa8cc'];
const CONFETTI = ['#d99a1c', '#7a5bd0', '#d4537e', '#2f8f9d'];

/** Decorative snow, or New Year confetti, drawn behind the page content. Draws nothing when reduced motion is requested. */
@Component({
  selector: 'app-seasonal-fall',
  standalone: true,
  template: `<canvas #canvas aria-hidden="true"></canvas>`,
  styles: `
    canvas { position: fixed; inset: 0; z-index: -1; width: 100%; height: 100%; pointer-events: none; }
  `
})
export class SeasonalFallComponent {
  readonly confetti = input(false);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => this.start());
  }

  private start(): void {
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const canvas = this.canvas().nativeElement;
    const context = motion ? canvas.getContext('2d') : null;
    if (!motion || !context) return;

    const confetti = this.confetti();
    const colors = confetti ? CONFETTI : SNOW;
    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let frame = 0;
    let previous = 0;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const oldWidth = width;
      const oldHeight = height;
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.min(130, Math.round((width * height) / 11000));
      // Keep existing flakes: mobile browsers resize whenever the address bar hides.
      flakes = Array.from({ length: count }, (_, i) => {
        const flake = flakes[i];
        return flake
          ? { ...flake, x: (flake.x / oldWidth) * width, y: (flake.y / oldHeight) * height }
          : createFlake(width, height, colors[i % colors.length]);
      });
    };

    const draw = (now: number) => {
      // Cap the step so flakes don't jump after the tab was in the background.
      const seconds = Math.min((now - previous) / 1000, 0.05);
      previous = now;
      context.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        flake.y += flake.speed * seconds;
        flake.phase += seconds * 0.8;
        flake.x += Math.sin(flake.phase) * flake.sway * seconds;
        if (flake.y > height + flake.radius) {
          flake.y = -flake.radius;
          flake.x = Math.random() * width;
        }
        context.globalAlpha = flake.alpha;
        context.fillStyle = flake.color;
        context.beginPath();
        if (confetti) {
          // A paper disc that appears to tumble as its height shrinks and grows.
          const size = 3 + flake.radius;
          context.ellipse(flake.x, flake.y, size, size * 0.5 * Math.abs(Math.cos(flake.phase * 2)) + 0.5, flake.phase, 0, Math.PI * 2);
        } else {
          context.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
        }
        context.fill();
      }
      frame = requestAnimationFrame(draw);
    };

    const applyMotion = () => {
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, width, height);
      if (motion.matches) return;
      previous = performance.now();
      frame = requestAnimationFrame(draw);
    };

    resize();
    applyMotion();
    window.addEventListener('resize', resize);
    motion.addEventListener('change', applyMotion);
    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      motion.removeEventListener('change', applyMotion);
    });
  }
}

function createFlake(width: number, height: number, color: string): Flake {
  const depth = Math.random();
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    radius: 1 + depth * 2.6,
    speed: 18 + depth * 38,
    sway: 6 + Math.random() * 14,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.2 + depth * 0.35,
    color
  };
}
