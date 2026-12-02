import { describe, expect, it } from 'vitest';
import {
  calculateHitValue,
  calculateX01Remaining,
  checkX01Bust,
  isValidDoubleOutCheckout,
  processCricketHit,
} from './scoring';
import { Hit, PlayerScore } from '../types';

const hit = (
  value: number,
  multiplier: 1 | 2 | 3,
  opts: Partial<Hit> = {}
): Hit => ({
  value,
  multiplier,
  isBull: value === 25 || opts.isBull === true,
  timestamp: 0,
  ...opts,
});

const emptyMarks = (): Record<number, number> => ({});

const player = (
  playerId: string,
  currentScore = 0,
  cricketMarks: Record<number, number> = emptyMarks()
): PlayerScore => ({
  playerId,
  currentScore,
  cricketMarks,
  initialScore: currentScore,
});

describe('calculateHitValue', () => {
  it('multiplies value by multiplier', () => {
    expect(calculateHitValue(hit(20, 3))).toBe(60);
    expect(calculateHitValue(hit(25, 2, { isBull: true }))).toBe(50);
  });
});

describe('calculateX01Remaining', () => {
  it('subtracts the turn total from the current score', () => {
    expect(calculateX01Remaining(501, [hit(20, 3), hit(20, 3), hit(20, 3)])).toBe(321);
  });

  it('returns the start score for an empty turn', () => {
    expect(calculateX01Remaining(301, [])).toBe(301);
  });
});

describe('isValidDoubleOutCheckout', () => {
  it('accepts legal finishes in 2–170', () => {
    expect(isValidDoubleOutCheckout(2)).toBe(true);
    expect(isValidDoubleOutCheckout(40)).toBe(true);
    expect(isValidDoubleOutCheckout(170)).toBe(true);
  });

  it('rejects bogey numbers and out-of-range scores', () => {
    for (const bogey of [159, 162, 163, 165, 166, 168, 169]) {
      expect(isValidDoubleOutCheckout(bogey)).toBe(false);
    }
    expect(isValidDoubleOutCheckout(0)).toBe(false);
    expect(isValidDoubleOutCheckout(1)).toBe(false);
    expect(isValidDoubleOutCheckout(171)).toBe(false);
  });
});

describe('checkX01Bust', () => {
  describe('Any checkout', () => {
    it('busts below zero', () => {
      expect(checkX01Bust(40, [hit(20, 3)], 'Any')).toBe(true);
    });

    it('allows finishing on a single', () => {
      expect(checkX01Bust(40, [hit(20, 1), hit(20, 1)], 'Any')).toBe(false);
    });

    it('allows leaving 1', () => {
      expect(checkX01Bust(41, [hit(20, 2)], 'Any')).toBe(false);
    });
  });

  describe('Double checkout', () => {
    it('busts below zero', () => {
      expect(checkX01Bust(40, [hit(20, 3)], 'Double')).toBe(true);
    });

    it('busts when leaving 1', () => {
      expect(checkX01Bust(41, [hit(20, 2)], 'Double')).toBe(true);
    });

    it('busts finishing on a single or treble', () => {
      expect(checkX01Bust(40, [hit(20, 1), hit(20, 1)], 'Double')).toBe(true);
      expect(checkX01Bust(60, [hit(20, 3)], 'Double')).toBe(true);
    });

    it('allows finishing on a double or bull', () => {
      expect(checkX01Bust(40, [hit(20, 2)], 'Double')).toBe(false);
      expect(checkX01Bust(50, [hit(25, 2, { isBull: true })], 'Double')).toBe(false);
    });

    it('allows a legal per-turn checkout total', () => {
      expect(
        checkX01Bust(40, [hit(40, 1, { isTurnScore: true })], 'Double')
      ).toBe(false);
    });

    it('busts an illegal per-turn checkout total (bogey start)', () => {
      expect(
        checkX01Bust(169, [hit(169, 1, { isTurnScore: true })], 'Double')
      ).toBe(true);
    });

    it('busts checkout with empty hits', () => {
      // remaining 0 with no darts — defensive edge
      expect(checkX01Bust(0, [], 'Double')).toBe(true);
    });

    it('does not bust a non-finishing legal leave', () => {
      expect(checkX01Bust(100, [hit(20, 3)], 'Double')).toBe(false);
    });
  });
});

describe('processCricketHit', () => {
  it('ignores non-cricket numbers', () => {
    const state = [player('a'), player('b')];
    const next = processCricketHit(state, 'a', hit(14, 3));
    expect(next[0].cricketMarks).toEqual({});
    expect(next[0].currentScore).toBe(0);
  });

  it('fills marks up to 3 before scoring', () => {
    const state = [player('a'), player('b')];
    const afterSingle = processCricketHit(state, 'a', hit(20, 1));
    expect(afterSingle[0].cricketMarks[20]).toBe(1);
    expect(afterSingle[0].currentScore).toBe(0);

    const afterTriple = processCricketHit(state, 'a', hit(20, 3));
    expect(afterTriple[0].cricketMarks[20]).toBe(3);
    expect(afterTriple[0].currentScore).toBe(0);
  });

  it('awards overflow points in Standard when opponents have not closed', () => {
    const state = [
      player('a', 0, { 20: 2 }),
      player('b', 0, { 20: 0 }),
    ];
    const next = processCricketHit(state, 'a', hit(20, 3)); // 1 to close + 2 overflow
    expect(next[0].cricketMarks[20]).toBe(5);
    expect(next[0].currentScore).toBe(40); // 2 * 20
    expect(next[1].currentScore).toBe(0);
  });

  it('does not score once all players have closed the number', () => {
    const state = [
      player('a', 0, { 20: 3 }),
      player('b', 0, { 20: 3 }),
    ];
    const next = processCricketHit(state, 'a', hit(20, 2));
    expect(next[0].cricketMarks[20]).toBe(5);
    expect(next[0].currentScore).toBe(0);
  });

  it('awards Cut-Throat points to opponents who have not closed', () => {
    const state = [
      player('a', 0, { 20: 3 }),
      player('b', 0, { 20: 1 }),
      player('c', 0, { 20: 3 }),
    ];
    const next = processCricketHit(state, 'a', hit(20, 2), 'CutThroat');
    expect(next[0].currentScore).toBe(0);
    expect(next[1].currentScore).toBe(40); // 2 * 20
    expect(next[2].currentScore).toBe(0);
  });

  it('returns unchanged state for unknown player', () => {
    const state = [player('a')];
    const next = processCricketHit(state, 'missing', hit(20, 3));
    expect(next).toEqual(state);
  });
});
