import { CheckoutMode, Hit, getBotAvgBand } from '../types';
import { isValidDoubleOutCheckout } from './scoring';

const randInt = (min: number, max: number): number =>
  Math.floor(Math.random() * (max - min + 1)) + min;

const randBetween = (min: number, max: number): number =>
  min + Math.random() * (max - min);

/** Sample a plausible 3-dart visit total around the bot's average band. */
const sampleVisitAroundBand = (avgMin: number, avgMax: number): number => {
  const mid = (avgMin + avgMax) / 2;
  const noise = randInt(-8, 12);
  return Math.max(0, Math.min(180, Math.round(mid + noise)));
};

const isValidVisit = (
  remaining: number,
  score: number,
  checkoutMode: CheckoutMode
): boolean => {
  if (score < 0 || score > 180) return false;
  if (score > remaining) return false;
  const left = remaining - score;
  if (checkoutMode === 'Double') {
    if (left === 1) return false;
    if (left === 0) return isValidDoubleOutCheckout(remaining);
  }
  return true;
};

/** Leave a legal non-finish remainder. */
const safeNonFinishScore = (
  remaining: number,
  preferred: number,
  checkoutMode: CheckoutMode
): number => {
  const minLeave = checkoutMode === 'Double' ? 2 : 1;
  let score = Math.min(preferred, remaining - minLeave);
  score = Math.max(0, score);
  if (!isValidVisit(remaining, score, checkoutMode) || score === remaining) {
    score = Math.max(0, remaining - minLeave);
  }
  if (!isValidVisit(remaining, score, checkoutMode)) return 0;
  return score;
};

/**
 * Harder checkouts succeed less often. Multiplier on the band's base checkout %.
 * Easy finishes (~40) ≈ full rate; 100+ is rare for pub-level bots.
 */
const checkoutDifficultyFactor = (remaining: number): number => {
  if (remaining <= 40) return 1;
  if (remaining <= 60) return 0.85;
  if (remaining <= 80) return 0.55;
  if (remaining <= 100) return 0.3;
  if (remaining <= 120) return 0.15;
  if (remaining <= 140) return 0.08;
  return 0.04;
};

/** Max remaining this skill will attempt as a one-visit finish. */
const maxAttemptRemaining = (avgMin: number, avgMax: number): number => {
  const mid = (avgMin + avgMax) / 2;
  return Math.min(170, Math.round(mid * 2.4));
  // 40–45 → ~102; 70–75 → 170
};

/**
 * Success probability when remaining is a legal finish.
 * Table checkout % × difficulty factor for the remaining score.
 */
const finishProbability = (
  remaining: number,
  avgMin: number,
  avgMax: number,
  checkoutMode: CheckoutMode
): number => {
  if (remaining <= 0) return 0;
  if (checkoutMode === 'Double' && !isValidDoubleOutCheckout(remaining)) return 0;
  if (checkoutMode === 'Any' && remaining > 170) return 0;
  if (remaining > maxAttemptRemaining(avgMin, avgMax)) return 0;

  const band = getBotAvgBand(avgMin, avgMax);
  const baseRate = randBetween(band.checkoutMin, band.checkoutMax);
  return baseRate * checkoutDifficultyFactor(remaining);
};

/**
 * Pick a legal visit score for the bot given remaining score and avg band.
 * Returns a single isTurnScore hit (round total).
 */
export const generateBotVisitHit = (
  remaining: number,
  checkoutMode: CheckoutMode,
  avgMin: number,
  avgMax: number
): Hit => {
  let score = 0;
  const mid = Math.round((avgMin + avgMax) / 2);

  const pFinish = finishProbability(remaining, avgMin, avgMax, checkoutMode);
  if (pFinish > 0 && Math.random() < pFinish) {
    score = remaining;
  }

  if (score === 0) {
    for (let i = 0; i < 12; i++) {
      const candidate = sampleVisitAroundBand(avgMin, avgMax);
      const clamped = Math.min(candidate, remaining);

      if (clamped === remaining) {
        // Would be a finish via band sample — only if table allows attempting it
        if (finishProbability(remaining, avgMin, avgMax, checkoutMode) > 0 && Math.random() < pFinish) {
          score = remaining;
          break;
        }
        score = safeNonFinishScore(remaining, candidate, checkoutMode);
        if (score > 0 || remaining <= 1) break;
        continue;
      }

      if (isValidVisit(remaining, clamped, checkoutMode)) {
        score = clamped;
        break;
      }

      if (checkoutMode === 'Double' && remaining <= 170) {
        const adjusted = safeNonFinishScore(remaining, clamped, checkoutMode);
        if (adjusted > 0 || remaining <= 2) {
          score = adjusted;
          break;
        }
      }
    }
  }

  if (!isValidVisit(remaining, score, checkoutMode)) {
    score = safeNonFinishScore(remaining, mid, checkoutMode);
  }

  // Never finish when attempt is out of band (e.g. 140 on 40–45)
  if (score === remaining && remaining > 0 && maxAttemptRemaining(avgMin, avgMax) < remaining) {
    score = safeNonFinishScore(remaining, mid, checkoutMode);
  }

  return {
    value: score,
    multiplier: 1,
    isBull: false,
    isTurnScore: true,
    timestamp: Date.now(),
  };
};

export const createBotPlayer = (avgMin: number, avgMax: number) => {
  const band = getBotAvgBand(avgMin, avgMax);
  return {
    id: `bot_${avgMin}_${avgMax}`,
    username: band.name,
    isBot: true,
    isGuest: true,
  };
};
