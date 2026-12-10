import { describe, expect, it } from 'vitest';
import {
  BOARD_RADII,
  SECTOR_ORDER,
  angleFromTopClockwise,
  confidenceForMappedHit,
  mapPointToHit,
  sectorIndexFromAngle,
} from './boardMap';
import { BoardCalibration } from '../../types';

const cal: BoardCalibration = {
  cx: 100,
  cy: 100,
  outerRadius: 100,
  sector20Angle: 0, // 20 at top
};

describe('angleFromTopClockwise', () => {
  it('returns ~0 at top', () => {
    expect(angleFromTopClockwise(100, 0, 100, 100)).toBeCloseTo(0, 5);
  });

  it('returns ~π/2 at right', () => {
    expect(angleFromTopClockwise(200, 100, 100, 100)).toBeCloseTo(Math.PI / 2, 5);
  });
});

describe('sectorIndexFromAngle', () => {
  it('maps top to sector 20 (index 0)', () => {
    expect(sectorIndexFromAngle(0, 0)).toBe(0);
    expect(SECTOR_ORDER[0]).toBe(20);
  });

  it('maps one sector clockwise to 1', () => {
    const angle = (2 * Math.PI) / 20;
    expect(SECTOR_ORDER[sectorIndexFromAngle(angle, 0)]).toBe(1);
  });
});

describe('mapPointToHit', () => {
  it('maps double bull at center', () => {
    const hit = mapPointToHit(100, 100, cal);
    expect(hit).toMatchObject({ value: 25, multiplier: 2, isBull: true, miss: false });
  });

  it('maps single bull just outside double bull', () => {
    const y = 100 - cal.outerRadius * ((BOARD_RADII.bullInner + BOARD_RADII.bullOuter) / 2);
    const hit = mapPointToHit(100, y, cal);
    expect(hit).toMatchObject({ value: 25, multiplier: 1, isBull: true });
  });

  it('maps single 20 near top mid-radius', () => {
    const y = 100 - cal.outerRadius * 0.75;
    const hit = mapPointToHit(100, y, cal);
    expect(hit).toMatchObject({ value: 20, multiplier: 1, isBull: false, miss: false });
  });

  it('maps triple 20', () => {
    const midT = (BOARD_RADII.tripleInner + BOARD_RADII.tripleOuter) / 2;
    const y = 100 - cal.outerRadius * midT;
    const hit = mapPointToHit(100, y, cal);
    expect(hit).toMatchObject({ value: 20, multiplier: 3, isBull: false });
  });

  it('maps double 20', () => {
    const midD = (BOARD_RADII.doubleInner + BOARD_RADII.doubleOuter) / 2;
    const y = 100 - cal.outerRadius * midD;
    const hit = mapPointToHit(100, y, cal);
    expect(hit).toMatchObject({ value: 20, multiplier: 2, isBull: false });
  });

  it('maps miss outside board', () => {
    const hit = mapPointToHit(100, -20, cal);
    expect(hit.miss).toBe(true);
    expect(hit.value).toBe(0);
  });

  it('respects rotated sector20Angle', () => {
    const rotated: BoardCalibration = { ...cal, sector20Angle: Math.PI / 2 }; // 20 at right
    const hit = mapPointToHit(175, 100, rotated);
    expect(hit.value).toBe(20);
    expect(hit.miss).toBe(false);
  });
});

describe('confidenceForMappedHit', () => {
  it('returns mid confidence for a miss', () => {
    expect(confidenceForMappedHit(mapPointToHit(100, -20, cal))).toBeGreaterThan(0);
    expect(confidenceForMappedHit(mapPointToHit(100, -20, cal))).toBeLessThan(0.6);
  });

  it('returns higher confidence near ring center', () => {
    const midT = (BOARD_RADII.tripleInner + BOARD_RADII.tripleOuter) / 2;
    const y = 100 - cal.outerRadius * midT;
    const c = confidenceForMappedHit(mapPointToHit(100, y, cal));
    expect(c).toBeGreaterThan(0.7);
  });
});
