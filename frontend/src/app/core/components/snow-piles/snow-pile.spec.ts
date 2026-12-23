import { distanceToSegment, snowLimits } from './snow-pile';

describe('snow piles', () => {
  it('tapers at both ends and never exceeds the depth', () => {
    const limits = snowLimits(new Array(60).fill(0), 10);
    expect(limits[0]).toBeLessThan(limits[30]);
    expect(limits[59]).toBeLessThan(limits[30]);
    expect(Math.max(...limits)).toBeLessThanOrEqual(10);
  });

  it('leaves gaps between letters bare', () => {
    const limits = snowLimits([4, 4, 4, NaN, NaN, 4, 4, 4], 6);
    expect(limits[3]).toBe(0);
    expect(limits[4]).toBe(0);
    expect(limits[1]).toBeGreaterThan(0);
  });

  it('keeps ledges that are too narrow bare', () => {
    expect(snowLimits([0, 0, NaN, 9, NaN], 6)).toEqual([0, 0, 0, 0, 0]);
  });

  it('measures to the whole pointer path, so fast swipes leave no gaps', () => {
    expect(distanceToSegment({ x: 50, y: 5 }, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(5);
    expect(distanceToSegment({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(5);
  });
});
