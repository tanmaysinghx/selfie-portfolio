export type RunStatus = 'ready' | 'running' | 'paused' | 'over';

export interface Cactus {
  id: number;
  x: number;
  width: number;
  height: number;
}

/** A jump pressed this long before landing still counts, in seconds. */
const JUMP_BUFFER = 0.12;

/** Small, time-based game model; rendering and input stay in the component. */
export class DinoRun {
  readonly ground = 164;
  readonly dinoX = 42;
  readonly dinoHeight = 48;
  width = 680;
  status: RunStatus = 'ready';
  lift = 0;
  distance = 0;
  obstacles: Cactus[] = [];
  private velocity = 0;
  private jumpBuffer = 0;
  private spawnIn = 0.8;
  private nextId = 0;

  constructor(private readonly random: () => number = Math.random) {}

  get score(): number { return Math.floor(this.distance / 10); }

  resize(width: number): void {
    this.width = Math.max(280, Math.min(720, width));
  }

  start(): void {
    this.status = 'running';
    this.distance = 0;
    this.lift = 0;
    this.velocity = 0;
    this.jumpBuffer = 0;
    this.obstacles = [];
    this.spawnIn = 0.8;
    this.jump();
  }

  jump(): void {
    if (this.status !== 'running') return;
    if (this.lift === 0) this.velocity = 640;
    else this.jumpBuffer = JUMP_BUFFER;
  }

  pause(): void {
    if (this.status === 'running') this.status = 'paused';
  }

  resume(): void {
    if (this.status === 'paused') this.status = 'running';
  }

  advance(elapsed: number): void {
    if (this.status !== 'running' || !Number.isFinite(elapsed) || elapsed <= 0) return;
    // Bound the catch-up after a slow frame so a cactus cannot skip through the player.
    const dt = Math.min(elapsed, 0.05);
    // A narrow track shows each cactus later, so its top speed is lower.
    const topSpeed = Math.min(480, Math.max(290, this.width * 1.05));
    const speed = Math.min(topSpeed, 270 + this.distance / 160);
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.distance += speed * dt;
    if (this.lift > 0 || this.velocity > 0) {
      this.lift = Math.max(0, this.lift + this.velocity * dt - 925 * dt * dt);
      this.velocity -= 1850 * dt;
      if (this.lift === 0) {
        this.velocity = this.jumpBuffer > 0 ? 640 : 0;
        this.jumpBuffer = 0;
      }
    }
    for (const cactus of this.obstacles) cactus.x -= speed * dt;
    this.obstacles = this.obstacles.filter(cactus => cactus.x + cactus.width > 0);

    this.spawnIn -= dt;
    if (this.spawnIn <= 0) {
      const size = Math.floor(this.random() * 3);
      this.obstacles.push({ id: this.nextId++, x: this.width + 24, width: 20 + size * 8, height: 32 + size * 8 });
      // Even at full speed, there is time to land before the next jump.
      this.spawnIn = 1.25 + this.random() * 0.7;
    }

    const left = this.dinoX + 8;
    const right = this.dinoX + 34;
    const top = this.ground - this.dinoHeight - this.lift + 6;
    const bottom = this.ground - this.lift - 3;
    if (this.obstacles.some(cactus =>
      right > cactus.x + 3 && left < cactus.x + cactus.width - 3 &&
      bottom > this.ground - cactus.height + 4 && top < this.ground
    )) this.status = 'over';
  }

  snapshot() {
    return {
      status: this.status,
      width: this.width,
      score: this.score,
      distance: this.distance,
      lift: this.lift,
      stride: this.status === 'running' && this.lift === 0 && Math.floor(this.distance / 42) % 2 === 1,
      obstacles: this.obstacles.map(cactus => ({ ...cactus }))
    };
  }
}
