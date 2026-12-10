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
  /** Min consecutive-frame changed pixels to start motion */
  minMotionPixels: number;
  /** Max consecutive-frame changed pixels while "settled" */
  settleMaxPixels: number;
  /** Consecutive settle frames after motion before emitting */
  settleFrames: number;
  /** Cooldown frames after a detection */
  cooldownFrames: number;
};

export const DEFAULT_DETECTOR_CONFIG: DartDetectorConfig = {
  threshold: 22,
  minMotionPixels: 60,
  settleMaxPixels: 45,
  settleFrames: 5,
  cooldownFrames: 18,
};

export type DetectorDebug = {
  phase: DetectorPhase;
  /** Consecutive-frame motion amount */
  frameDelta: number;
  /** Pixels different from stable board baseline */
  baselineDelta: number;
};

/**
 * Dart-landed detector.
 *
 * Motion / settle uses consecutive frames (hand + flying dart cause flicker).
 * Tip location uses baseline vs current (dart that stayed in the board).
 * After emit, baseline advances to the new board state (with darts in it).
 */
export class DartDetector {
  private baseline: GrayFrame | null = null;
  private prev: GrayFrame | null = null;
  private phase: DetectorPhase = 'idle';
  private settleCount = 0;
  private cooldown = 0;
  private lastDebug: DetectorDebug = { phase: 'idle', frameDelta: 0, baselineDelta: 0 };
  readonly config: DartDetectorConfig;

  constructor(config: Partial<DartDetectorConfig> = {}) {
    this.config = { ...DEFAULT_DETECTOR_CONFIG, ...config };
  }

  reset(): void {
    this.baseline = null;
    this.prev = null;
    this.phase = 'idle';
    this.settleCount = 0;
    this.cooldown = 0;
    this.lastDebug = { phase: 'idle', frameDelta: 0, baselineDelta: 0 };
  }

  setBaseline(frame: GrayFrame): void {
    this.baseline = frame;
    this.prev = frame;
    this.phase = 'idle';
    this.settleCount = 0;
    this.cooldown = 0;
  }

  getPhase(): DetectorPhase {
    return this.phase;
  }

  getDebug(): DetectorDebug {
    return this.lastDebug;
  }

  /**
   * Feed a new gray frame. Returns a detection when a dart appears to have landed.
   */
  push(frame: GrayFrame, cx: number, cy: number): DartDetection | null {
    if (!this.baseline) {
      this.baseline = frame;
      this.prev = frame;
      return null;
    }

    if (!this.prev) {
      this.prev = frame;
      return null;
    }

    const frameDiff = absDiff(this.prev, frame);
    const baselineDiff = absDiff(this.baseline, frame);
    this.prev = frame;

    if (!frameDiff || !baselineDiff) {
      this.baseline = frame;
      return null;
    }

    const frameDelta = countAboveThreshold(frameDiff, this.config.threshold);
    const baselineDelta = countAboveThreshold(baselineDiff, this.config.threshold);
    this.lastDebug = { phase: this.phase, frameDelta, baselineDelta };

    if (this.cooldown > 0) {
      this.cooldown--;
      if (this.cooldown === 0) {
        // Board is stable again with the new dart(s) in it
        this.baseline = frame;
        this.phase = 'idle';
        this.settleCount = 0;
      }
      return null;
    }

    if (this.phase === 'idle') {
      if (frameDelta >= this.config.minMotionPixels) {
        this.phase = 'motion';
        this.settleCount = 0;
        this.lastDebug.phase = 'motion';
      }
      return null;
    }

    if (this.phase === 'motion') {
      if (frameDelta <= this.config.settleMaxPixels) {
        this.phase = 'settle';
        this.settleCount = 1;
        this.lastDebug.phase = 'settle';
      }
      return null;
    }

    // settle — image quiet again; require a real change vs pre-throw baseline
    if (frameDelta > this.config.settleMaxPixels) {
      this.phase = 'motion';
      this.settleCount = 0;
      this.lastDebug.phase = 'motion';
      return null;
    }

    this.settleCount++;
    this.lastDebug.phase = 'settle';
    if (this.settleCount < this.config.settleFrames) return null;

    // Need a meaningful new blob vs baseline (the lodged dart)
    if (baselineDelta < this.config.minMotionPixels) {
      // Motion without lasting change (hand waved) — ignore
      this.phase = 'idle';
      this.settleCount = 0;
      this.lastDebug.phase = 'idle';
      return null;
    }

    const tip = tipClosestToCenter(baselineDiff, this.config.threshold, cx, cy);
    this.cooldown = this.config.cooldownFrames;
    this.phase = 'idle';
    this.settleCount = 0;
    this.lastDebug.phase = 'idle';
    return tip;
  }
}
