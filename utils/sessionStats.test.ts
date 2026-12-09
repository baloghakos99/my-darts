import { describe, expect, it } from 'vitest';
import { GameMode, MatchSummary } from '../types';
import {
  buildSessionAggregatesFromMatches,
  localDayBounds,
  selectMatchesForLocalDaySession,
  sessionPairRowsFromAgg,
} from './sessionStats';
import { h2hPairId } from './h2h';

const match = (
  partial: Partial<MatchSummary> &
    Pick<MatchSummary, 'playerIds' | 'winnerId' | 'date' | 'mode'>
): MatchSummary =>
  ({
    id: partial.id ?? 'm1',
    playerNames: [],
    winnerName: '',
    finalScores: [],
    ...partial,
  }) as MatchSummary;

describe('sessionStats', () => {
  it('aggregates W/L and pair H2H for a session', () => {
    const matches = [
      match({
        id: '1',
        date: '2026-01-01T00:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['a', 'b'],
        winnerId: 'a',
        sessionId: 's1',
      }),
      match({
        id: '2',
        date: '2026-01-01T01:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['a', 'b'],
        winnerId: 'b',
        sessionId: 's1',
      }),
      match({
        id: '3',
        date: '2026-01-01T02:00:00.000Z',
        mode: GameMode.CRICKET,
        playerIds: ['a', 'c'],
        winnerId: 'a',
        sessionId: 's1',
      }),
    ];

    const agg = buildSessionAggregatesFromMatches(matches);
    expect(agg.playerStats.a?.x01).toMatchObject({
      played: 2,
      wins: 1,
      losses: 1,
    });
    expect(agg.playerStats.a?.cricket).toMatchObject({
      played: 1,
      wins: 1,
      losses: 0,
    });
    expect(agg.pairH2h[h2hPairId('a', 'b')]?.x01).toEqual({ a: 1, b: 1 });

    const rows = sessionPairRowsFromAgg({
      id: 's1',
      createdBy: 'a',
      status: 'active',
      playerIds: ['a', 'b', 'c'],
      playerNames: ['A', 'B', 'C'],
      dateCreated: '2026-01-01',
      playerStats: agg.playerStats,
      pairH2h: agg.pairH2h,
    });
    const ab = rows.find((r) => r.aId === 'a' && r.bId === 'b');
    expect(ab).toMatchObject({ aWins: 1, bWins: 1, played: 2 });
  });

  it('selects untagged human matches for a local calendar day', () => {
    const { startMs, endMs } = localDayBounds('2026-12-08');
    const inDay = new Date(2026, 11, 8, 15, 0, 0, 0).toISOString();
    const nextDay = new Date(2026, 11, 9, 1, 0, 0, 0).toISOString();

    const { playerIds, matches } = selectMatchesForLocalDaySession(
      [
        match({
          id: 'in',
          date: inDay,
          mode: GameMode.X01_301,
          playerIds: ['a', 'b'],
          winnerId: 'a',
        }),
        match({
          id: 'pub',
          date: inDay,
          mode: GameMode.X01_301,
          playerIds: ['a', 'c'],
          winnerId: 'c',
        }),
        match({
          id: 'bot',
          date: inDay,
          mode: GameMode.X01_301,
          playerIds: ['a', 'bot_40_45'],
          winnerId: 'a',
          isBotMatch: true,
        }),
        match({
          id: 'tagged',
          date: inDay,
          mode: GameMode.X01_301,
          playerIds: ['a', 'b'],
          winnerId: 'b',
          sessionId: 'existing',
        }),
        match({
          id: 'out',
          date: nextDay,
          mode: GameMode.X01_301,
          playerIds: ['a', 'd'],
          winnerId: 'a',
        }),
      ],
      startMs,
      endMs
    );

    expect(matches.map((m) => m.id).sort()).toEqual(['in', 'pub']);
    expect(playerIds).toEqual(['a', 'b', 'c']);
  });
});
