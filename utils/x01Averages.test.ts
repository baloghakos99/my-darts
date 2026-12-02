import { describe, expect, it } from 'vitest';
import { computeX01TurnAverages, getTurnScore } from './x01Averages';
import { Hit, Turn } from '../types';

const hit = (
  value: number,
  multiplier: 1 | 2 | 3,
  opts: Partial<Hit> = {}
): Hit => ({
  value,
  multiplier,
  isBull: false,
  timestamp: 0,
  ...opts,
});

const turn = (
  startScore: number,
  hits: Hit[],
  opts: Partial<Turn> = {}
): Turn => ({
  playerId: 'a',
  hits,
  startScore,
  turnStartPlayers: [],
  ...opts,
});

describe('getTurnScore', () => {
  it('sums hit values', () => {
    expect(
      getTurnScore(turn(501, [hit(20, 3), hit(20, 3), hit(19, 1)]))
    ).toBe(139);
  });
});

describe('computeX01TurnAverages', () => {
  it('returns empty defaults for no turns', () => {
    expect(computeX01TurnAverages([])).toEqual({
      avg9: null,
      avg12: null,
      highestThrow: 0,
      highestCheckout: null,
    });
  });

  it('averages first 3 and first 4 visits (oldest-first)', () => {
    // newest-first input: last visit listed first
    const turns = [
      turn(140, [hit(40, 1)]), // visit 4 → 40
      turn(200, [hit(60, 1)]), // visit 3 → 60
      turn(280, [hit(80, 1)]), // visit 2 → 80
      turn(401, [hit(121, 1)]), // visit 1 → 121
    ];
    const { avg9, avg12, highestThrow, highestCheckout } =
      computeX01TurnAverages(turns);

    expect(avg9).toBeCloseTo((121 + 80 + 60) / 3);
    expect(avg12).toBeCloseTo((121 + 80 + 60 + 40) / 4);
    expect(highestThrow).toBe(121);
    expect(highestCheckout).toBe(40); // newest visit score
  });

  it('counts busted visits as 0 for averages and highest throw', () => {
    const turns = [
      turn(40, [hit(20, 2)]), // finish 40
      turn(100, [hit(20, 3)], { isBust: true }), // busted 60
      turn(160, [hit(60, 1)]),
      turn(220, [hit(60, 1)]),
    ];
    const { avg9, avg12, highestThrow } = computeX01TurnAverages(turns, 'Any');

    // oldest-first effective: 60, 60, 0, 40
    expect(avg9).toBeCloseTo((60 + 60 + 0) / 3);
    expect(avg12).toBeCloseTo((60 + 60 + 0 + 40) / 4);
    expect(highestThrow).toBe(60);
  });

  it('recomputes Double Out busts when isBust is missing', () => {
    // 180 from 150 leaves -30 → bust under any mode
    const turns = [turn(150, [hit(60, 1), hit(60, 1), hit(60, 1)])];
    const { avg9, highestThrow } = computeX01TurnAverages(turns, 'Double');
    expect(avg9).toBe(0);
    expect(highestThrow).toBe(0);
  });
});
