import { describe, expect, it } from 'vitest';
import { calculateTurnResult } from './turnResult';
import { GameMode, Hit, PlayerScore } from '../types';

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

const player = (
  playerId: string,
  currentScore: number,
  cricketMarks: Record<number, number> = {}
): PlayerScore => ({
  playerId,
  currentScore,
  cricketMarks,
  initialScore: currentScore,
});

describe('calculateTurnResult — X01', () => {
  it('subtracts a legal visit and does not end the match', () => {
    const start = [player('a', 501), player('b', 501)];
    const { updatedPlayers, winnerId, bust } = calculateTurnResult(
      start,
      [hit(20, 3), hit(20, 3), hit(20, 3)],
      GameMode.X01_501,
      0
    );
    expect(bust).toBe(false);
    expect(winnerId).toBeNull();
    expect(updatedPlayers[0].currentScore).toBe(321);
    expect(start[0].currentScore).toBe(501); // immutable snapshot
  });

  it('detects a double-out checkout win', () => {
    const start = [player('a', 40), player('b', 100)];
    const { updatedPlayers, winnerId, bust } = calculateTurnResult(
      start,
      [hit(20, 2)],
      GameMode.X01_501,
      0,
      'Double'
    );
    expect(bust).toBe(false);
    expect(winnerId).toBe('a');
    expect(updatedPlayers[0].currentScore).toBe(0);
  });

  it('busts leaving 1 under Double Out and keeps the start score', () => {
    const start = [player('a', 41), player('b', 100)];
    const { updatedPlayers, winnerId, bust } = calculateTurnResult(
      start,
      [hit(20, 2)],
      GameMode.X01_501,
      0,
      'Double'
    );
    expect(bust).toBe(true);
    expect(winnerId).toBeNull();
    expect(updatedPlayers[0].currentScore).toBe(41);
  });

  it('allows finishing on a single under Any checkout', () => {
    const start = [player('a', 20), player('b', 100)];
    const { winnerId, bust } = calculateTurnResult(
      start,
      [hit(20, 1)],
      GameMode.X01_301,
      0,
      'Any'
    );
    expect(bust).toBe(false);
    expect(winnerId).toBe('a');
  });
});

describe('calculateTurnResult — Cricket', () => {
  const closed = (): Record<number, number> => ({
    20: 3,
    19: 3,
    18: 3,
    17: 3,
    16: 3,
    15: 3,
    25: 2,
  });

  it('wins Standard when closing the last mark (scores forced to 0)', () => {
    const start = [
      player('a', 0, closed()),
      player('b', 0, { 20: 3, 19: 3, 18: 3, 17: 3, 16: 3, 15: 0, 25: 0 }),
    ];
    const { updatedPlayers, winnerId, bust } = calculateTurnResult(
      start,
      [hit(25, 1, { isBull: true })],
      GameMode.CRICKET,
      0,
      'Any',
      'Standard'
    );
    expect(bust).toBe(false);
    expect(winnerId).toBe('a');
    expect(updatedPlayers.every((p) => p.currentScore === 0)).toBe(true);
    expect(updatedPlayers[0].cricketMarks[25]).toBe(3);
  });

  it('wins Cut-Throat when all closed and score is lowest', () => {
    const start = [
      player('a', 20, closed()),
      player('b', 40, { 20: 1 }),
    ];
    const { winnerId } = calculateTurnResult(
      start,
      [hit(25, 1, { isBull: true })],
      GameMode.CRICKET,
      0,
      'Any',
      'CutThroat'
    );
    expect(winnerId).toBe('a');
  });

  it('does not win Cut-Throat if opponents have a lower score', () => {
    const start = [
      player('a', 60, closed()),
      player('b', 20, { 20: 1 }),
    ];
    const { winnerId } = calculateTurnResult(
      start,
      [hit(25, 1, { isBull: true })],
      GameMode.CRICKET,
      0,
      'Any',
      'CutThroat'
    );
    expect(winnerId).toBeNull();
  });
});
