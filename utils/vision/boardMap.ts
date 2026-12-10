import { BoardCalibration, Hit } from '../../types';

/** Standard dartboard order, clockwise from top (sector 20). */
export const SECTOR_ORDER = [
  20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5,
] as const;

/** Radii as fractions of the outer double ring. */
export const BOARD_RADII = {
  bullInner: 6.35 / 170, // double bull (50)
  bullOuter: 15.9 / 170, // single bull (25)
  tripleInner: 99 / 170,
  tripleOuter: 107 / 170,
  doubleInner: 162 / 170,
  doubleOuter: 1,
} as const;

const TWO_PI = Math.PI * 2;
const SECTOR_WIDTH = TWO_PI / 20;

/**
 * Angle from image top, clockwise, in radians.
 * Canvas / image coords: +x right, +y down.
 */
export function angleFromTopClockwise(x: number, y: number, cx: number, cy: number): number {
  const dx = x - cx;
  const dy = y - cy;
  let angle = Math.atan2(dx, -dy); // 0 at top, +clockwise
  if (angle < 0) angle += TWO_PI;
  return angle;
}

export function sectorIndexFromAngle(angleFromTop: number, sector20Angle: number): number {
  let relative = angleFromTop - sector20Angle;
  relative = ((relative % TWO_PI) + TWO_PI) % TWO_PI;
  // Center of sector 20 is at sector20Angle; sector spans ± half width
  const idx = Math.floor((relative + SECTOR_WIDTH / 2) / SECTOR_WIDTH) % 20;
  return idx;
}

export type MappedHit = Pick<Hit, 'value' | 'multiplier' | 'isBull'> & {
  sector: number;
  radiusRatio: number;
  miss: boolean;
};

/**
 * Map an image pixel to a dartboard hit using geometric calibration.
 */
export function mapPointToHit(
  x: number,
  y: number,
  calibration: BoardCalibration
): MappedHit {
  const { cx, cy, outerRadius, sector20Angle } = calibration;
  const dx = x - cx;
  const dy = y - cy;
  const dist = Math.hypot(dx, dy);
  const radiusRatio = outerRadius > 0 ? dist / outerRadius : Infinity;

  if (radiusRatio > BOARD_RADII.doubleOuter * 1.05) {
    return { value: 0, multiplier: 1, isBull: false, sector: 0, radiusRatio, miss: true };
  }

  if (radiusRatio <= BOARD_RADII.bullInner) {
    return { value: 25, multiplier: 2, isBull: true, sector: 25, radiusRatio, miss: false };
  }
  if (radiusRatio <= BOARD_RADII.bullOuter) {
    return { value: 25, multiplier: 1, isBull: true, sector: 25, radiusRatio, miss: false };
  }

  const angle = angleFromTopClockwise(x, y, cx, cy);
  const idx = sectorIndexFromAngle(angle, sector20Angle);
  const sector = SECTOR_ORDER[idx];

  let multiplier: 1 | 2 | 3 = 1;
  if (radiusRatio >= BOARD_RADII.tripleInner && radiusRatio <= BOARD_RADII.tripleOuter) {
    multiplier = 3;
  } else if (radiusRatio >= BOARD_RADII.doubleInner && radiusRatio <= BOARD_RADII.doubleOuter) {
    multiplier = 2;
  }

  return {
    value: sector,
    multiplier,
    isBull: false,
    sector,
    radiusRatio,
    miss: false,
  };
}

/** Rough confidence from how centered the tip is within its ring band. */
export function confidenceForMappedHit(mapped: MappedHit): number {
  if (mapped.miss) return 0.4;
  if (mapped.isBull) {
    const edge =
      mapped.multiplier === 2
        ? mapped.radiusRatio / BOARD_RADII.bullInner
        : (mapped.radiusRatio - BOARD_RADII.bullInner) /
          (BOARD_RADII.bullOuter - BOARD_RADII.bullInner);
    return clampConfidence(1 - Math.abs(edge - 0.5));
  }

  const r = mapped.radiusRatio;
  let bandCenter: number;
  let bandHalf: number;
  if (mapped.multiplier === 3) {
    bandCenter = (BOARD_RADII.tripleInner + BOARD_RADII.tripleOuter) / 2;
    bandHalf = (BOARD_RADII.tripleOuter - BOARD_RADII.tripleInner) / 2;
  } else if (mapped.multiplier === 2) {
    bandCenter = (BOARD_RADII.doubleInner + BOARD_RADII.doubleOuter) / 2;
    bandHalf = (BOARD_RADII.doubleOuter - BOARD_RADII.doubleInner) / 2;
  } else if (r < BOARD_RADII.tripleInner) {
    bandCenter = (BOARD_RADII.bullOuter + BOARD_RADII.tripleInner) / 2;
    bandHalf = (BOARD_RADII.tripleInner - BOARD_RADII.bullOuter) / 2;
  } else {
    bandCenter = (BOARD_RADII.tripleOuter + BOARD_RADII.doubleInner) / 2;
    bandHalf = (BOARD_RADII.doubleInner - BOARD_RADII.tripleOuter) / 2;
  }

  const closeness = 1 - Math.min(1, Math.abs(r - bandCenter) / Math.max(bandHalf, 0.001));
  return clampConfidence(0.55 + 0.4 * closeness);
}

function clampConfidence(n: number): number {
  return Math.max(0.05, Math.min(0.99, n));
}
