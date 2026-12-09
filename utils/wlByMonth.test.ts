import { describe, expect, it } from 'vitest';
import { GameMode, MatchSummary } from '../types';
import {
  buildWlByMonthFromMatches,
  monthlyWlForYear,
  sumModeWl,
} from './wlByMonth';

const match = (
  partial: Partial<MatchSummary> & Pick<MatchSummary, 'playerIds' | 'winnerId' | 'date' | 'mode'>
): MatchSummary =>
  ({
    id: partial.id ?? 'm1',
    playerNames: [],
    winnerName: '',
    finalScores: [],
    ...partial,
  }) as MatchSummary;

describe('wlByMonth', () => {
  it('aggregates wins and losses by year/month/mode', () => {
    const matches = [
      match({
        id: '1',
        date: '2026-03-10T12:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['a', 'b'],
        winnerId: 'a',
      }),
      match({
        id: '2',
        date: '2026-03-11T12:00:00.000Z',
        mode: GameMode.X01_501,
        playerIds: ['a', 'b'],
        winnerId: 'b',
      }),
      match({
        id: '3',
        date: '2026-04-01T12:00:00.000Z',
        mode: GameMode.CRICKET,
        playerIds: ['a', 'b'],
        winnerId: 'a',
      }),
      match({
        id: 'bot',
        date: '2026-03-12T12:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['a', 'bot_1'],
        winnerId: 'a',
        isBotMatch: true,
      }),
    ];

    const byPlayer = buildWlByMonthFromMatches(matches);

    expect(sumModeWl(byPlayer.a, 'x01')).toEqual({ w: 1, l: 1 });
    expect(sumModeWl(byPlayer.a, 'cricket')).toEqual({ w: 1, l: 0 });
    expect(sumModeWl(byPlayer.b, 'x01')).toEqual({ w: 1, l: 1 });
    expect(sumModeWl(byPlayer.a, 'x01', 2026)).toEqual({ w: 1, l: 1 });

    const months = monthlyWlForYear(byPlayer.a, 'x01', 2026);
    expect(months).toEqual([{ month: '03', monthIndex: 2, wins: 1, losses: 1 }]);
  });

  it('skips guest and bot player ids', () => {
    const matches = [
      match({
        date: '2026-01-01T00:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['real', 'guest_1'],
        winnerId: 'real',
      }),
    ];
    const byPlayer = buildWlByMonthFromMatches(matches);
    expect(Object.keys(byPlayer)).toEqual(['real']);
    expect(sumModeWl(byPlayer.real, 'x01')).toEqual({ w: 1, l: 0 });
  });
});
