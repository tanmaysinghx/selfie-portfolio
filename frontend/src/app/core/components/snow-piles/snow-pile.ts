/** Width of one column of snow, in px. */
const COLUMN = 3;
/** Seconds for a bare surface to get about two thirds of its snow back. */
const SETTLE_SECONDS = 22;
/** Narrower ledges, like the steep side of a letter, hold no snow. */
const MIN_COLUMNS = 3;
/** How close the pointer has to come to brush snow away, in px. */
const REACH = 26;

export interface Point { x: number; y: number; }
export interface SnowPileOptions { depth: number; text: boolean; }

/** Snow resting on one element: along its top edge, or on the tops of its letters. */
export class SnowPile {
  readonly canvas = document.createElement('canvas');
  visible = false;
  /** Surface height per column, measured down from the element's top. NaN where nothing can rest. */
  private surface: number[] = [];
  private limit: number[] = [];
  private snow: number[] = [];
  private settledAt: number;

  constructor(readonly host: HTMLElement, private readonly options: SnowPileOptions, now: number) {
    // Start as if it had already been snowing for a little while.
    this.settledAt = now - 6000;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.dataset['snow'] = '';
    this.canvas.style.cssText = 'position:absolute;pointer-events:none;max-width:none';
    this.attach();
  }

  attach(): void {
    if (getComputedStyle(this.host).position === 'static') this.host.style.position = 'relative';
    this.host.prepend(this.canvas);
    this.measure();
  }

  detach(): void {
    this.canvas.remove();
  }

  /** Re-reads the element's shape. Existing snow is kept where it still fits. */
  measure(): void {
    const { host, canvas, options } = this;
    const width = host.offsetWidth;
    const height = options.text ? host.offsetHeight : 0;
    const columns = Math.ceil(width / COLUMN);
    this.surface = options.text ? letterTops(host, columns) : new Array(columns).fill(0);
    this.limit = snowLimits(this.surface, options.depth);
    this.snow = this.limit.map((limit, i) => Math.min(this.snow[i] ?? 0, limit));

    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const headroom = options.depth + 2;
    canvas.width = Math.max(1, width * ratio);
    canvas.height = (height + headroom + 1) * ratio;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height + headroom + 1}px`;
    canvas.style.left = `${-host.clientLeft}px`;
    canvas.style.top = `${-host.clientTop - headroom}px`;
    canvas.getContext('2d')?.setTransform(ratio, 0, 0, ratio, 0, headroom * ratio);
  }

  /** Catches up on however much time has passed, so off-screen piles cost nothing. */
  settle(now: number): void {
    const progress = 1 - Math.exp(-(now - this.settledAt) / 1000 / SETTLE_SECONDS);
    this.settledAt = now;
    this.snow = this.snow.map((depth, i) => depth + (this.limit[i] - depth) * progress);
    this.draw();
  }

  /** Clears snow near the pointer's path and returns where it was, in viewport coordinates. */
  brush(from: Point, to: Point): Point[] {
    const box = this.host.getBoundingClientRect();
    const bottom = this.options.text ? box.bottom : box.top;
    if (Math.max(from.x, to.x) < box.left - REACH || Math.min(from.x, to.x) > box.right + REACH ||
        Math.max(from.y, to.y) < box.top - REACH - this.options.depth || Math.min(from.y, to.y) > bottom + REACH) return [];

    const loose: Point[] = [];
    for (let i = 0; i < this.snow.length; i++) {
      if (this.snow[i] < 0.3) continue;
      const point = { x: box.left + i * COLUMN, y: box.top + this.surface[i] - this.snow[i] / 2 };
      const distance = distanceToSegment(point, from, to);
      if (distance >= REACH) continue;
      // Leave a soft slope at the rim of the cleared patch.
      const left = this.limit[i] * Math.max(0, (distance / REACH - 0.6) / 0.4);
      if (left >= this.snow[i]) continue;
      if (this.snow[i] - left > 1.5) loose.push(point);
      this.snow[i] = left;
    }
    if (loose.length) this.draw();
    return loose;
  }

  private draw(): void {
    const context = this.canvas.getContext('2d');
    if (!context) return;
    const { snow, surface, options } = this;
    context.clearRect(0, -options.depth - 2, this.host.offsetWidth, this.canvas.height);
    context.lineJoin = 'round';

    for (let start = 0; start < snow.length; start++) {
      if (!(snow[start] > 0.3)) continue;
      let end = start;
      while (end + 1 < snow.length && snow[end + 1] > 0.3 && isLevel(surface[end], surface[end + 1])) end++;
      const crest = new Path2D();
      crest.moveTo(start * COLUMN, surface[start]);
      for (let i = start; i <= end; i++) crest.lineTo((i + 0.5) * COLUMN, surface[i] - snow[i]);
      crest.lineTo((end + 1) * COLUMN, surface[end]);
      const body = new Path2D(crest);
      for (let i = end; i >= start; i--) body.lineTo((i + 0.5) * COLUMN, surface[i] + 1);
      body.closePath();
      // Blue shade at the base, a bright top layer, then a thin outline: white alone vanishes on a pale page.
      context.fillStyle = '#b4cfe4';
      context.fill(body);
      context.save();
      context.clip(body);
      context.strokeStyle = '#ffffff';
      context.lineWidth = options.depth * 1.1;
      context.stroke(crest);
      context.restore();
      context.strokeStyle = '#86abc9';
      context.lineWidth = 1.2;
      context.stroke(crest);
      start = end;
    }
  }
}

function isLevel(a: number, b: number): boolean {
  return Math.abs(a - b) <= COLUMN * 1.4;
}

/** Deepest snow per column: lumpy, and tapering to nothing where the surface ends or drops away. */
export function snowLimits(surface: number[], depth: number): number[] {
  const limits: number[] = new Array(surface.length).fill(0);
  const seed = Math.random() * 100;
  for (let start = 0; start < surface.length; start++) {
    if (Number.isNaN(surface[start])) continue;
    let end = start;
    while (end + 1 < surface.length && isLevel(surface[end], surface[end + 1])) end++;
    for (let i = start; i <= end && end - start + 1 >= MIN_COLUMNS; i++) {
      const edge = (Math.min(i - start, end - i) + 0.5) * COLUMN;
      const taper = Math.min(1, Math.sqrt(edge / (depth * 1.6)));
      const lumps = 0.78 + 0.14 * Math.sin(seed + i * 0.13) + 0.08 * Math.sin(seed * 2 + i * 0.37);
      limits[i] = depth * taper * lumps;
    }
    start = end;
  }
  return limits;
}

/** Draws the element's text off-screen and finds the highest inked pixel in each column. */
function letterTops(host: HTMLElement, columns: number): number[] {
  const tops: number[] = new Array(columns).fill(NaN);
  const width = host.offsetWidth;
  const height = host.offsetHeight;
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!context || !width || !height) return tops;
  context.canvas.width = width;
  context.canvas.height = height;
  const style = getComputedStyle(host);
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  if ('letterSpacing' in context) context.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
  const text = host.textContent?.trim() ?? '';
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = context.measureText(text);
  context.fillText(text, 0, (height - ascent - descent) / 2 + ascent);

  const { data } = context.getImageData(0, 0, width, height);
  for (let column = 0; column < columns; column++) {
    const x = Math.min(width - 1, Math.round((column + 0.5) * COLUMN));
    for (let y = 0; y < height; y++) {
      if (data[(y * width + x) * 4 + 3] > 128) { tops[column] = y; break; }
    }
  }
  return tops;
}

export function distanceToSegment(point: Point, from: Point, to: Point): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / length)) : 0;
  return Math.hypot(point.x - from.x - t * dx, point.y - from.y - t * dy);
}
