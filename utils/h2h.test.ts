import { describe, expect, it } from 'vitest';
import { GameMode, MatchSummary } from '../types';
import {
  buildH2hFromMatches,
  h2hPairId,
  sharedTournamentPlacements,
  winsForPlayer,
} from './h2h';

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

describe('h2h', () => {
  it('builds pair docs from 1v1 matches only', () => {
    const matches = [
      match({
        id: '1',
        date: '2026-01-01T00:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['b', 'a'],
        winnerId: 'a',
      }),
      match({
        id: '2',
        date: '2026-01-02T00:00:00.000Z',
        mode: GameMode.CRICKET,
        playerIds: ['a', 'b'],
        winnerId: 'b',
      }),
      match({
        id: '3',
        date: '2026-01-03T00:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['a', 'b', 'c'],
        winnerId: 'a',
      }),
      match({
        id: 'bot',
        date: '2026-01-04T00:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['a', 'bot_1'],
        winnerId: 'a',
        isBotMatch: true,
      }),
    ];

    const byPair = buildH2hFromMatches(matches);
    expect(Object.keys(byPair)).toEqual([h2hPairId('a', 'b')]);
    const doc = byPair[h2hPairId('a', 'b')];
    expect(winsForPlayer(doc, 'a')).toEqual({ x01: 1, cricket: 0, total: 1 });
    expect(winsForPlayer(doc, 'b')).toEqual({ x01: 0, cricket: 1, total: 1 });
    expect(doc.games).toBe(2);
    expect(doc.recentMatches?.map((m) => m.id)).toEqual(['2', '1']);
  });

  it('intersects tournamentResults for shared placements', () => {
    const shared = sharedTournamentPlacements(
      [
        { tournamentId: 't1', date: '2026-02-01', place: 1 },
        { tournamentId: 't2', date: '2026-03-01', place: 3 },
      ],
      [
        { tournamentId: 't1', date: '2026-02-01', place: 2 },
        { tournamentId: 't3', date: '2026-04-01', place: 1 },
      ],
      'a',
      'b'
    );
    expect(shared).toHaveLength(1);
    expect(shared[0].places).toEqual({ a: 1, b: 2 });
  });
});
