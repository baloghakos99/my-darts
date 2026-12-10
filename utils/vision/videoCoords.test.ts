import { describe, expect, it } from 'vitest';
import { clientToContainedPoint } from './videoCoords';

describe('clientToContainedPoint', () => {
  it('maps center of matching aspect box', () => {
    const rect = { left: 0, top: 0, width: 400, height: 300 } as DOMRect;
    const p = clientToContainedPoint(200, 150, rect, 800, 600);
    expect(p).toEqual({ x: 400, y: 300 });
  });

  it('accounts for letterboxing', () => {
    // Element wider than 4:3 media → side bars
    const rect = { left: 0, top: 0, width: 800, height: 300 } as DOMRect;
    // media 400x300 → content fits height: contentW=400, offsetX=200
    const p = clientToContainedPoint(200 + 200, 150, rect, 400, 300);
    expect(p?.x).toBeCloseTo(200, 5);
    expect(p?.y).toBeCloseTo(150, 5);
  });

  it('returns null outside content', () => {
    const rect = { left: 0, top: 0, width: 800, height: 300 } as DOMRect;
    expect(clientToContainedPoint(10, 150, rect, 400, 300)).toBeNull();
  });
});
