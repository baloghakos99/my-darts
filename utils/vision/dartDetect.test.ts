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

function withBlob(base: GrayFrame, x: number, y: number, value = 255): GrayFrame {
  const next: GrayFrame = {
    width: base.width,
    height: base.height,
    data: new Uint8ClampedArray(base.data),
  };
  next.data[y * base.width + x] = value;
  // thicken a bit so minMotionPixels can be small in tests
  if (x + 1 < base.width) next.data[y * base.width + x + 1] = value;
  if (y + 1 < base.height) next.data[(y + 1) * base.width + x] = value;
  return next;
}

describe('absDiff / tipClosestToCenter', () => {
  it('finds tip closest to center among changed pixels', () => {
    const a = solid(10, 10, 0);
    const b = solid(10, 10, 0);
    b.data[2 * 10 + 2] = 100;
    b.data[5 * 10 + 5] = 100;
    const diff = absDiff(a, b)!;
    expect(countAboveThreshold(diff, 50)).toBe(2);
    const tip = tipClosestToCenter(diff, 50, 5, 5);
    expect(tip).toMatchObject({ x: 5, y: 5 });
  });
});

describe('DartDetector', () => {
  it('emits after consecutive-frame motion then settle, using baseline tip', () => {
    const d = new DartDetector({
      threshold: 20,
      minMotionPixels: 1,
      settleMaxPixels: 0,
      settleFrames: 2,
      cooldownFrames: 1,
    });
    const base = solid(8, 8, 0);
    d.setBaseline(base);

    // Frame with new dart vs previous empty → motion
    const withDart = withBlob(base, 4, 4);
    expect(d.push(withDart, 4, 4)).toBeNull();
    expect(d.getPhase()).toBe('motion');

    // Same board again → settle (no consecutive change)
    expect(d.push(withDart, 4, 4)).toBeNull();
    const hit = d.push(withDart, 4, 4);
    expect(hit).toMatchObject({ x: 4, y: 4 });
  });

  it('ignores motion that leaves no lasting board change', () => {
    const d = new DartDetector({
      threshold: 20,
      minMotionPixels: 1,
      settleMaxPixels: 0,
      settleFrames: 2,
      cooldownFrames: 1,
    });
    const base = solid(8, 8, 0);
    d.setBaseline(base);

    const flash = withBlob(base, 3, 3);
    expect(d.push(flash, 4, 4)).toBeNull(); // motion
    // returning to empty still differs from previous frame → still motion/settle path
    expect(d.push(base, 4, 4)).toBeNull();
    expect(d.push(base, 4, 4)).toBeNull(); // quiet settle frames
    expect(d.push(base, 4, 4)).toBeNull(); // no lasting boardΔ → ignore
    expect(d.getPhase()).toBe('idle');
  });
});
