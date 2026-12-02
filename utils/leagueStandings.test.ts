import { describe, expect, it } from 'vitest';
import {
  applyStandingOrderOverride,
  assignCompetitionPlaces,
  compareLeagueStandings,
  compareRecordOnly,
  findAdvancementCircularTies,
  findCircularTieGroups,
  findPodiumCircularTies,
  getStandingPlace,
  LeagueStandingComparable,
} from './leagueStandings';
import { TournamentMatch } from '../types';

const standing = (
  playerId: string,
  wins: number,
  matchesPlayed: number,
  tournamentAvg12: number | null = null
): LeagueStandingComparable => ({
  playerId,
  wins,
  matchesPlayed,
  tournamentAvg12,
});

const finished = (
  player1Id: string,
  player2Id: string,
  winnerId: string,
  id = `${player1Id}-${player2Id}`
): TournamentMatch => ({
  id,
  player1Id,
  player2Id,
  status: 'finished',
  winnerId,
});

describe('compareLeagueStandings', () => {
  it('ranks more wins first', () => {
    const a = standing('a', 3, 4);
    const b = standing('b', 2, 4);
    expect(compareLeagueStandings(a, b, [])).toBeLessThan(0);
  });

  it('breaks equal wins by fewer matches played', () => {
    const a = standing('a', 2, 3);
    const b = standing('b', 2, 4);
    expect(compareLeagueStandings(a, b, [])).toBeLessThan(0);
  });

  it('breaks equal records by head-to-head', () => {
    const a = standing('a', 2, 3);
    const b = standing('b', 2, 3);
    const matches = [finished('a', 'b', 'a')];
    expect(compareLeagueStandings(a, b, matches)).toBeLessThan(0);
    expect(compareLeagueStandings(b, a, matches)).toBeGreaterThan(0);
  });

  it('breaks remaining ties by higher 12-dart average', () => {
    const a = standing('a', 2, 3, 55);
    const b = standing('b', 2, 3, 48);
    expect(compareLeagueStandings(a, b, [])).toBeLessThan(0);
  });

  it('treats null average as worse than a real average', () => {
    const a = standing('a', 2, 3, null);
    const b = standing('b', 2, 3, 40);
    expect(compareLeagueStandings(a, b, [])).toBeGreaterThan(0);
  });

  it('ignores unfinished matches for H2H', () => {
    const a = standing('a', 1, 2);
    const b = standing('b', 1, 2);
    const matches: TournamentMatch[] = [
      {
        id: 'pending',
        player1Id: 'a',
        player2Id: 'b',
        status: 'pending',
        winnerId: null,
      },
    ];
    expect(compareLeagueStandings(a, b, matches)).toBe(0);
  });
});

describe('compareRecordOnly', () => {
  it('sorts by wins then matches played', () => {
    expect(compareRecordOnly({ wins: 3, matchesPlayed: 4 }, { wins: 2, matchesPlayed: 2 })).toBeLessThan(0);
    expect(compareRecordOnly({ wins: 2, matchesPlayed: 3 }, { wins: 2, matchesPlayed: 4 })).toBeLessThan(0);
  });
});

describe('circular H2H ties', () => {
  const a = standing('a', 2, 3, 50);
  const b = standing('b', 2, 3, 45);
  const c = standing('c', 2, 3, 40);
  // A>B, B>C, C>A
  const circularMatches = [
    finished('a', 'b', 'a'),
    finished('b', 'c', 'b'),
    finished('c', 'a', 'c'),
  ];

  it('detects a 3-player circular record group', () => {
    const groups = findCircularTieGroups([a, b, c], circularMatches);
    expect(groups).toHaveLength(1);
    expect(groups[0].map((p) => p.playerId).sort()).toEqual(['a', 'b', 'c']);
  });

  it('does not flag a transitive H2H chain as circular', () => {
    const transitive = [
      finished('a', 'b', 'a'),
      finished('b', 'c', 'b'),
      finished('c', 'a', 'a'), // A beats C → A > B > C
    ];
    expect(findCircularTieGroups([a, b, c], transitive)).toEqual([]);
  });

  it('ignores groups smaller than 3', () => {
    expect(
      findCircularTieGroups([a, b], [finished('a', 'b', 'a')])
    ).toEqual([]);
  });

  it('finds podium-overlapping circular ties', () => {
    const sorted = [a, b, c, standing('d', 1, 3)];
    const podium = findPodiumCircularTies(sorted, circularMatches);
    expect(podium).toHaveLength(1);
    expect(podium[0].startIndex).toBe(0);
    expect(podium[0].playerIds).toEqual(['a', 'b', 'c']);
  });

  it('finds advancement circular ties for a cut of 2', () => {
    const sorted = [a, b, c];
    const ties = findAdvancementCircularTies(sorted, circularMatches, 2);
    expect(ties).toHaveLength(1);
    expect(ties[0].playerIds).toEqual(['a', 'b', 'c']);
  });
});

describe('assignCompetitionPlaces', () => {
  it('assigns 1224 ranking for tied records', () => {
    const ordered = [
      { wins: 3, matchesPlayed: 4, id: 'a' },
      { wins: 2, matchesPlayed: 4, id: 'b' },
      { wins: 2, matchesPlayed: 4, id: 'c' },
      { wins: 1, matchesPlayed: 4, id: 'd' },
    ];
    const places = assignCompetitionPlaces(ordered);
    expect(places.map((p) => p.place)).toEqual([1, 2, 2, 4]);
  });

  it('respects startPlace', () => {
    const ordered = [
      { wins: 1, matchesPlayed: 2 },
      { wins: 0, matchesPlayed: 2 },
    ];
    expect(assignCompetitionPlaces(ordered, 3).map((p) => p.place)).toEqual([3, 4]);
  });
});

describe('getStandingPlace', () => {
  it('prefers stored place', () => {
    expect(
      getStandingPlace(
        [
          { playerId: 'a', place: 2 },
          { playerId: 'b', place: 1 },
        ],
        'a'
      )
    ).toBe(2);
  });

  it('falls back to index + 1 for legacy entries', () => {
    expect(
      getStandingPlace([{ playerId: 'a' }, { playerId: 'b' }], 'b')
    ).toBe(2);
  });

  it('returns null when missing', () => {
    expect(getStandingPlace(undefined, 'a')).toBeNull();
    expect(getStandingPlace([{ playerId: 'a' }], 'z')).toBeNull();
  });
});

describe('applyStandingOrderOverride', () => {
  const sorted = [
    standing('a', 2, 3),
    standing('b', 2, 3),
    standing('c', 2, 3),
    standing('d', 1, 3),
  ];

  it('reorders only the overridden block', () => {
    const next = applyStandingOrderOverride(sorted, ['c', 'a', 'b']);
    expect(next.map((p) => p.playerId)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('ignores unknown ids and no-ops for fewer than 2 relevant ids', () => {
    expect(applyStandingOrderOverride(sorted, ['x', 'a']).map((p) => p.playerId)).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(applyStandingOrderOverride(sorted, []).map((p) => p.playerId)).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
  });
});
