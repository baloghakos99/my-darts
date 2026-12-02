import { CheckoutMode, Turn } from '../types';
import { checkX01Bust } from './scoring';

export const getTurnScore = (turn: Turn): number =>
  turn.hits.reduce((sum, hit) => sum + hit.value * hit.multiplier, 0);

export type X01TurnAverages = {
  avg9: number | null;
  avg12: number | null;
  highestThrow: number;
  highestCheckout: number | null;
};

/**
 * Compute X01 visit stats from a player's turns newest-first.
 * Bust visits count as 0 for averages / highest throw.
 * `highestCheckout` is the score of the newest visit (caller decides if it was a finish).
 */
export const computeX01TurnAverages = (
  turnsNewestFirst: Turn[],
  checkoutMode: CheckoutMode = 'Any'
): X01TurnAverages => {
  if (!turnsNewestFirst.length) {
    return {
      avg9: null,
      avg12: null,
      highestThrow: 0,
      highestCheckout: null,
    };
  }

  const turnsOldestFirst = [...turnsNewestFirst].reverse();

  const effectiveScores = turnsOldestFirst.map((turn) => {
    const bust =
      !!turn.isBust ||
      checkX01Bust(turn.startScore, turn.hits ?? [], checkoutMode);
    return bust ? 0 : getTurnScore(turn);
  });

  const highestThrow =
    effectiveScores.length > 0 ? Math.max(...effectiveScores) : 0;

  const scores9 = effectiveScores.slice(0, Math.min(effectiveScores.length, 3));
  const avg9 =
    scores9.length > 0
      ? scores9.reduce((sum, s) => sum + s, 0) / scores9.length
      : null;

  const scores12 = effectiveScores.slice(
    0,
    Math.min(effectiveScores.length, 4)
  );
  const avg12 =
    scores12.length > 0
      ? scores12.reduce((sum, s) => sum + s, 0) / scores12.length
      : null;

  const highestCheckout =
    turnsNewestFirst.length > 0 ? getTurnScore(turnsNewestFirst[0]) : null;

  return { avg9, avg12, highestThrow, highestCheckout };
};
