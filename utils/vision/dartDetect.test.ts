import { describe, expect, it } from 'vitest';
import {
  DartDetector,
  absDiff,
  countAboveThreshold,
  tipClosestToCenter,
  type GrayFrame,
} from './dartDetect';

function solid(width: number, height: number, value: number): GrayFrame {
  return { width, height, data: new Uint8ClampedArray(width * height).fill(value) };
}

describe('absDiff / tipClosestToCenter', () => {
  it('finds tip closest to center among changed pixels', () => {
    const a = solid(10, 10, 0);
    const b = solid(10, 10, 0);
    b.data[2 * 10 + 2] = 100; // far
    b.data[5 * 10 + 5] = 100; // center
    const diff = absDiff(a, b)!;
    expect(countAboveThreshold(diff, 50)).toBe(2);
    const tip = tipClosestToCenter(diff, 50, 5, 5);
    expect(tip).toMatchObject({ x: 5, y: 5 });
  });
});

describe('DartDetector', () => {
  it('emits after motion then settle', () => {
    const d = new DartDetector({
      threshold: 20,
      minMotionPixels: 1,
      settleMaxPixels: 0,
      settleFrames: 2,
      cooldownFrames: 1,
    });
    const base = solid(8, 8, 0);
    d.setBaseline(base);

    const motion = solid(8, 8, 0);
    motion.data[4 * 8 + 4] = 255;
    expect(d.push(motion, 4, 4)).toBeNull();
    expect(d.getPhase()).toBe('motion');

    const quiet = solid(8, 8, 0);
    expect(d.push(quiet, 4, 4)).toBeNull(); // settle count 1
    const hit = d.push(quiet, 4, 4);
    expect(hit).toMatchObject({ x: 4, y: 4 });
  });
});
