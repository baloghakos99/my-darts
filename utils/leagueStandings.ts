import { TournamentMatch } from '../types';

export type LeagueStandingComparable = {
  playerId: string;
  wins: number;
  matchesPlayed: number;
  tournamentAvg12: number | null;
};

/**
 * League / group table order:
 * 1) more wins
 * 2) fewer matches played
 * 3) head-to-head wins among finished matches between the two players
 * 4) higher tournament 12-dart average
 */
export const compareLeagueStandings = (
  a: LeagueStandingComparable,
  b: LeagueStandingComparable,
  matches: TournamentMatch[]
): number => {
  if (b.wins !== a.wins) return b.wins - a.wins;
  if (a.matchesPlayed !== b.matchesPlayed) return a.matchesPlayed - b.matchesPlayed;

  const h2h = headToHeadWins(a.playerId, b.playerId, matches);
  if (h2h.aWins !== h2h.bWins) return h2h.bWins - h2h.aWins;

  const aAvg12 = a.tournamentAvg12 ?? -Infinity;
  const bAvg12 = b.tournamentAvg12 ?? -Infinity;
  if (aAvg12 !== bAvg12) return bAvg12 - aAvg12;
  return 0;
};

const headToHeadWins = (
  playerAId: string,
  playerBId: string,
  matches: TournamentMatch[]
) => {
  let aWins = 0;
  let bWins = 0;
  matches.forEach((m) => {
    if (m.status !== 'finished') return;
    const isPair =
      (m.player1Id === playerAId && m.player2Id === playerBId) ||
      (m.player1Id === playerBId && m.player2Id === playerAId);
    if (!isPair) return;
    if (m.winnerId === playerAId) aWins += 1;
    else if (m.winnerId === playerBId) bWins += 1;
  });
  return { aWins, bWins };
};

const hasDirectedCycle = (ids: string[], edges: Map<string, string[]>): boolean => {
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map<string, number>(ids.map((id) => [id, WHITE]));

  const dfs = (node: string): boolean => {
    color.set(node, GRAY);
    for (const next of edges.get(node) ?? []) {
      const c = color.get(next) ?? WHITE;
      if (c === GRAY) return true;
      if (c === WHITE && dfs(next)) return true;
    }
    color.set(node, BLACK);
    return false;
  };

  for (const id of ids) {
    if ((color.get(id) ?? WHITE) === WHITE && dfs(id)) return true;
  }
  return false;
};

/**
 * Players with the same wins + matchesPlayed form a "record group".
 * Within such a group, a circular head-to-head (A>B>C>A) cannot be ranked
 * consistently by pairwise H2H. We treat that as an unresolved circular tie.
 */
export const findCircularTieGroups = <T extends LeagueStandingComparable>(
  players: T[],
  matches: TournamentMatch[]
): T[][] => {
  const byRecord = new Map<string, T[]>();
  players.forEach((p) => {
    const key = `${p.wins}|${p.matchesPlayed}`;
    const list = byRecord.get(key) ?? [];
    list.push(p);
    byRecord.set(key, list);
  });

  const groups: T[][] = [];

  byRecord.forEach((group) => {
    if (group.length < 3) return;

    const ids = group.map((p) => p.playerId);
    const edges = new Map<string, string[]>();
    ids.forEach((id) => edges.set(id, []));

    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        const h2h = headToHeadWins(a.playerId, b.playerId, matches);
        if (h2h.aWins > h2h.bWins) {
          edges.get(a.playerId)!.push(b.playerId);
        } else if (h2h.bWins > h2h.aWins) {
          edges.get(b.playerId)!.push(a.playerId);
        }
      }
    }

    if (hasDirectedCycle(ids, edges)) {
      groups.push(group);
    }
  });

  return groups;
};

export type PodiumCircularTie = {
  /** 0-based start index in the sorted standings */
  startIndex: number;
  playerIds: string[];
};

/**
 * Among sorted standings, find circular H2H groups whose occupied ranks
 * overlap the given cut (inclusive 0-based last index that matters).
 * Podium = cutIndex 2 (places 1–3). Cup advancement with N advancers = cutIndex N-1.
 */
export const findCircularTiesOverlappingCut = <T extends LeagueStandingComparable>(
  sortedStandings: T[],
  matches: TournamentMatch[],
  cutIndex: number
): PodiumCircularTie[] => {
  if (cutIndex < 0) return [];
  const circularGroups = findCircularTieGroups(sortedStandings, matches);
  const indexById = new Map(sortedStandings.map((s, i) => [s.playerId, i]));

  return circularGroups
    .map((group) => {
      const indices = group
        .map((p) => indexById.get(p.playerId))
        .filter((i): i is number => i != null)
        .sort((a, b) => a - b);
      if (indices.length === 0) return null;
      const startIndex = indices[0];
      const endIndex = indices[indices.length - 1];
      if (endIndex < 0 || startIndex > cutIndex) return null;
      return {
        startIndex,
        playerIds: indices.map((i) => sortedStandings[i].playerId),
      };
    })
    .filter((g): g is PodiumCircularTie => g != null && g.playerIds.length >= 3);
};

/**
 * Among sorted standings, find circular H2H groups whose occupied ranks
 * overlap the podium (places 1–3, i.e. indices 0–2).
 */
export const findPodiumCircularTies = <T extends LeagueStandingComparable>(
  sortedStandings: T[],
  matches: TournamentMatch[]
): PodiumCircularTie[] =>
  findCircularTiesOverlappingCut(sortedStandings, matches, 2);

/**
 * Circular H2H groups that affect cup advancement (top `advancingCount` places).
 */
export const findAdvancementCircularTies = <T extends LeagueStandingComparable>(
  sortedStandings: T[],
  matches: TournamentMatch[],
  advancingCount: number
): PodiumCircularTie[] =>
  findCircularTiesOverlappingCut(
    sortedStandings,
    matches,
    Math.max(0, advancingCount - 1)
  );

/** Sort by record only: more wins, then fewer matches (no H2H / average). */
export const compareRecordOnly = (
  a: Pick<LeagueStandingComparable, 'wins' | 'matchesPlayed'>,
  b: Pick<LeagueStandingComparable, 'wins' | 'matchesPlayed'>
): number => {
  if (b.wins !== a.wins) return b.wins - a.wins;
  return a.matchesPlayed - b.matchesPlayed;
};

/**
 * Competition ranking (“1224”): equal wins + matchesPlayed share a place;
 * the next distinct place skips ahead by the size of the tied block.
 * `startPlace` is the place number for the first entry (1-based).
 */
export const assignCompetitionPlaces = <
  T extends { wins: number; matchesPlayed: number }
>(
  ordered: T[],
  startPlace = 1
): (T & { place: number })[] => {
  const result: (T & { place: number })[] = [];
  let i = 0;
  while (i < ordered.length) {
    const place = startPlace + i;
    let j = i + 1;
    while (
      j < ordered.length &&
      ordered[j].wins === ordered[i].wins &&
      ordered[j].matchesPlayed === ordered[i].matchesPlayed
    ) {
      j += 1;
    }
    for (let k = i; k < j; k++) {
      result.push({ ...ordered[k], place });
    }
    i = j;
  }
  return result;
};

/** Prefer stored `place`; fall back to array index + 1 for legacy standings. */
export const getStandingPlace = (
  standings: { playerId: string; place?: number }[] | undefined,
  playerId: string
): number | null => {
  if (!standings?.length) return null;
  const entry = standings.find((s) => s.playerId === playerId);
  if (!entry) return null;
  if (typeof entry.place === 'number' && entry.place > 0) return entry.place;
  const idx = standings.findIndex((s) => s.playerId === playerId);
  return idx >= 0 ? idx + 1 : null;
};

/**
 * Reorder players inside a circular-tie block according to `orderedIds`.
 * Players outside the block keep their relative positions.
 * IDs not present in this standings list are ignored (so a shared tournament
 * override can include players from multiple cup groups).
 */
export const applyStandingOrderOverride = <T extends { playerId: string }>(
  sortedStandings: T[],
  orderedIds: string[]
): T[] => {
  if (!orderedIds.length) return sortedStandings;

  const byId = new Map(sortedStandings.map((s) => [s.playerId, s]));
  const relevantOrdered = orderedIds.filter((id) => byId.has(id));
  if (relevantOrdered.length < 2) return sortedStandings;

  const overrideSet = new Set(relevantOrdered);

  const indices = sortedStandings
    .map((s, i) => (overrideSet.has(s.playerId) ? i : -1))
    .filter((i) => i >= 0);

  if (indices.length !== relevantOrdered.length) return sortedStandings;

  const result = [...sortedStandings];
  indices.forEach((standingsIndex, orderIdx) => {
    const player = byId.get(relevantOrdered[orderIdx]);
    if (player) result[standingsIndex] = player;
  });
  return result;
};
