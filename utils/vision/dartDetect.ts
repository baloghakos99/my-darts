export type GrayFrame = {
  width: number;
  height: number;
  /** 0–255 luminance, length width*height */
  data: Uint8ClampedArray;
};

export type DartDetection = {
  x: number;
  y: number;
  changedPixels: number;
};

/**
 * Convert RGBA ImageData to grayscale luminance.
 */
export function rgbaToGray(imageData: ImageData): GrayFrame {
  const { width, height, data } = imageData;
  const gray = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    gray[j] = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) | 0;
  }
  return { width, height, data: gray };
}

/**
 * Absolute difference between two gray frames. Returns null if sizes differ.
 */
export function absDiff(a: GrayFrame, b: GrayFrame): GrayFrame | null {
  if (a.width !== b.width || a.height !== b.height) return null;
  const data = new Uint8ClampedArray(a.data.length);
  for (let i = 0; i < a.data.length; i++) {
    data[i] = Math.abs(a.data[i] - b.data[i]);
  }
  return { width: a.width, height: a.height, data };
}

export function countAboveThreshold(frame: GrayFrame, threshold: number): number {
  let n = 0;
  for (let i = 0; i < frame.data.length; i++) {
    if (frame.data[i] >= threshold) n++;
  }
  return n;
}

/**
 * Among pixels above threshold, pick the one closest to the board center
 * (proxy for dart tip on the board plane).
 */
export function tipClosestToCenter(
  diff: GrayFrame,
  threshold: number,
  cx: number,
  cy: number
): DartDetection | null {
  let bestX = 0;
  let bestY = 0;
  let bestDist = Infinity;
  let changed = 0;
  const { width, height, data } = diff;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = data[y * width + x];
      if (v < threshold) continue;
      changed++;
      const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < bestDist) {
        bestDist = d;
        bestX = x;
        bestY = y;
      }
    }
  }

  if (changed === 0) return null;
  return { x: bestX, y: bestY, changedPixels: changed };
}

export type DetectorPhase = 'idle' | 'motion' | 'settle';

export type DartDetectorConfig = {
  /** Diff luminance threshold 0–255 */
  threshold: number;
  /** Min changed pixels to start motion */
  minMotionPixels: number;
  /** Max changed pixels while "settled" (noise floor) */
  settleMaxPixels: number;
  /** Consecutive settle frames after motion before emitting */
  settleFrames: number;
  /** Cooldown frames after a detection */
  cooldownFrames: number;
};

export const DEFAULT_DETECTOR_CONFIG: DartDetectorConfig = {
  threshold: 28,
  minMotionPixels: 80,
  settleMaxPixels: 40,
  settleFrames: 4,
  cooldownFrames: 12,
};

/**
 * Stateful dart-landed detector: idle → motion → settle → emit tip → cooldown.
 */
export class DartDetector {
  private baseline: GrayFrame | null = null;
  private phase: DetectorPhase = 'idle';
  private settleCount = 0;
  private cooldown = 0;
  private lastMotionTip: DartDetection | null = null;
  readonly config: DartDetectorConfig;

  constructor(config: Partial<DartDetectorConfig> = {}) {
    this.config = { ...DEFAULT_DETECTOR_CONFIG, ...config };
  }

  reset(): void {
    this.baseline = null;
    this.phase = 'idle';
    this.settleCount = 0;
    this.cooldown = 0;
    this.lastMotionTip = null;
  }

  setBaseline(frame: GrayFrame): void {
    this.baseline = frame;
    this.phase = 'idle';
    this.settleCount = 0;
    this.cooldown = 0;
    this.lastMotionTip = null;
  }

  getPhase(): DetectorPhase {
    return this.phase;
  }

  /**
   * Feed a new gray frame. Returns a detection when a dart appears to have landed.
   */
  push(frame: GrayFrame, cx: number, cy: number): DartDetection | null {
    if (!this.baseline) {
      this.baseline = frame;
      return null;
    }

    if (this.cooldown > 0) {
      this.cooldown--;
      if (this.cooldown === 0) {
        this.baseline = frame;
        this.phase = 'idle';
      }
      return null;
    }

    const diff = absDiff(this.baseline, frame);
    if (!diff) {
      this.baseline = frame;
      return null;
    }

    const changed = countAboveThreshold(diff, this.config.threshold);
    const tip = tipClosestToCenter(diff, this.config.threshold, cx, cy);

    if (this.phase === 'idle') {
      if (changed >= this.config.minMotionPixels && tip) {
        this.phase = 'motion';
        this.lastMotionTip = tip;
        this.settleCount = 0;
      }
      return null;
    }

    if (this.phase === 'motion') {
      if (tip) this.lastMotionTip = tip;
      if (changed <= this.config.settleMaxPixels) {
        this.phase = 'settle';
        this.settleCount = 1;
      }
      return null;
    }

    // settle
    if (changed > this.config.settleMaxPixels) {
      this.phase = 'motion';
      this.settleCount = 0;
      if (tip) this.lastMotionTip = tip;
      return null;
    }

    this.settleCount++;
    if (this.settleCount < this.config.settleFrames) return null;

    const result = this.lastMotionTip;
    this.cooldown = this.config.cooldownFrames;
    this.phase = 'idle';
    this.settleCount = 0;
    this.lastMotionTip = null;
    // baseline updates after cooldown
    return result;
  }
}
