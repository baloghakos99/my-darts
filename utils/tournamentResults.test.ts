import { describe, expect, it } from 'vitest';
import { Tournament } from '../types';
import {
  buildTournamentResultsFromTournaments,
  summarizeTournamentResults,
  tournamentResultSeries,
} from './tournamentResults';

const tournament = (partial: Partial<Tournament> & Pick<Tournament, 'id' | 'playerIds'>): Tournament =>
  ({
    createdBy: 'a',
    status: 'finished',
    mode: '301' as any,
    matches: [],
    dateCreated: '2026-01-01T00:00:00.000Z',
    ...partial,
  }) as Tournament;

describe('tournamentResults', () => {
  it('builds lean entries per player from finished tournaments', () => {
    const tournaments = [
      tournament({
        id: 't1',
        dateFinished: '2026-02-01T00:00:00.000Z',
        playerIds: ['a', 'b', 'c'],
        winnerOnly: true,
        standings: [
          { playerId: 'a', name: 'A', wins: 2, matchesPlayed: 2, place: 1, tournamentAvg12: 55 },
          { playerId: 'b', name: 'B', wins: 1, matchesPlayed: 2, place: 2 },
          { playerId: 'c', name: 'C', wins: 0, matchesPlayed: 2, place: 3 },
        ],
      }),
      tournament({
        id: 't2',
        dateFinished: '2026-03-01T00:00:00.000Z',
        playerIds: ['a', 'b'],
        standings: [
          { playerId: 'b', name: 'B', wins: 1, matchesPlayed: 1, place: 1 },
          { playerId: 'a', name: 'A', wins: 0, matchesPlayed: 1, place: 2 },
        ],
      }),
      tournament({
        id: 'active',
        status: 'active',
        playerIds: ['a', 'b'],
        standings: [],
      }),
    ];

    const byPlayer = buildTournamentResultsFromTournaments(tournaments);
    expect(byPlayer.a).toHaveLength(2);
    expect(byPlayer.a[0]).toMatchObject({
      tournamentId: 't1',
      place: 1,
      tournamentAvg12: 55,
      winnerOnly: true,
    });
    expect(byPlayer.a[1]).toMatchObject({ tournamentId: 't2', place: 2 });

    const summary = summarizeTournamentResults(byPlayer.a);
    expect(summary).toMatchObject({
      tournamentsPlayed: 2,
      first: 1,
      second: 1,
      third: 0,
      medalPoints: 5,
    });

    const pubOnly = summarizeTournamentResults(byPlayer.a, { pubCounterOnly: true });
    expect(pubOnly.tournamentsPlayed).toBe(1);
    expect(pubOnly.first).toBe(1);

    const series = tournamentResultSeries(byPlayer.a, { year: 2026 });
    expect(series.map((r) => r.tournamentId)).toEqual(['t1', 't2']);
  });

  it('skips guest players', () => {
    const tournaments = [
      tournament({
        id: 't1',
        dateFinished: '2026-02-01T00:00:00.000Z',
        playerIds: ['real', 'guest_1'],
        standings: [
          { playerId: 'real', name: 'R', wins: 1, matchesPlayed: 1, place: 1 },
          { playerId: 'guest_1', name: 'G', wins: 0, matchesPlayed: 1, place: 2 },
        ],
      }),
    ];
    const byPlayer = buildTournamentResultsFromTournaments(tournaments);
    expect(Object.keys(byPlayer)).toEqual(['real']);
  });
});
