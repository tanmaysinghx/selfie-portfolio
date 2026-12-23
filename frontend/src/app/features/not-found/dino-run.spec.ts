import { DinoRun } from './dino-run';

function advance(run: DinoRun, seconds: number, fps = 60): void {
  for (let frame = 0; frame < seconds * fps; frame++) run.advance(1 / fps);
}

describe('Dinosaur runner', () => {
  it('jumps, ignores mid-air jumps, and lands back on the ground', () => {
    const run = new DinoRun(() => 0);
    const reference = new DinoRun(() => 0);
    run.start(); reference.start();
    advance(run, 0.2); advance(reference, 0.2);
    expect(run.lift).toBeGreaterThan(0);
    run.jump();
    advance(run, 0.2); advance(reference, 0.2);
    expect(run.lift).toBeCloseTo(reference.lift);
    advance(run, 0.35);
    expect(run.lift).toBe(0);
    run.jump(); run.advance(1 / 60);
    expect(run.lift).toBeGreaterThan(0);
  });

  it('remembers a jump pressed just before landing', () => {
    const run = new DinoRun(() => 0);
    run.start();
    advance(run, 0.62);
    expect(run.lift).toBeGreaterThan(0);
    run.jump();
    advance(run, 0.2);
    expect(run.lift).toBeGreaterThan(40);
  });

  it('keeps a lower top speed on a narrow track', () => {
    const [phone, desktop] = [350, 720].map(width => {
      const run = new DinoRun(() => 0);
      run.resize(width);
      run.start();
      run.distance = 100_000;
      run.advance(0.05);
      return run.distance - 100_000;
    });
    expect(phone).toBeLessThan(desktop * 0.8);
  });

  it('can clear a cactus, but ends the run on a ground collision', () => {
    const airborne = new DinoRun(() => 0);
    airborne.start(); advance(airborne, 0.2);
    airborne.obstacles = [{ id: 1, x: 55, width: 24, height: 40 }];
    airborne.advance(1 / 60);
    expect(airborne.status).toBe('running');

    const grounded = new DinoRun(() => 0);
    grounded.start(); advance(grounded, 0.75);
    grounded.obstacles = [{ id: 1, x: 55, width: 24, height: 40 }];
    grounded.advance(1 / 60);
    expect(grounded.status).toBe('over');
    const finalScore = grounded.score;
    advance(grounded, 2);
    expect(grounded.score).toBe(finalScore);
  });

  it('freezes while paused and resets score and obstacles on restart', () => {
    const run = new DinoRun(() => 0);
    run.start(); advance(run, 1);
    expect(run.score).toBeGreaterThan(0);
    expect(run.obstacles).toHaveLength(1);
    run.pause();
    const paused = run.snapshot();
    advance(run, 5);
    expect(run.snapshot()).toEqual(paused);
    run.resume(); run.advance(1 / 60);
    expect(run.distance).toBeGreaterThan(paused.distance);
    run.start();
    expect(run.score).toBe(0);
    expect(run.obstacles).toHaveLength(0);
  });

  it('runs at the same speed across frame rates and bounds delayed frames', () => {
    const fast = new DinoRun(() => 0);
    const slow = new DinoRun(() => 0);
    fast.start(); slow.start();
    advance(fast, 1, 120); advance(slow, 1, 30);
    expect(Math.abs(fast.distance - slow.distance)).toBeLessThan(0.1);
    const before = fast.distance;
    fast.advance(20);
    expect(fast.distance - before).toBeLessThan(25);
  });
});
