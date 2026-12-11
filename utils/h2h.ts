import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import { GameMode, MatchSummary } from '../types';
import { computeX01TurnAverages } from './x01Averages';
import { isPersistedPlayerId, wlModeFromMatch, WlMode } from './wlByMonth';

/** How many encounters to keep embedded on each h2h/{pair} doc. */
export const H2H_RECENT_LIMIT = 5;

export type H2hRecentEncounter = {
  id: string;
  date: string;
  mode: MatchSummary['mode'] | string;
  winnerId: string;
  playerIds: string[];
  playerNames: string[];
  finalScores: { playerId: string; name: string; score: number }[];
  /** Precomputed so the Stats UI needs no match history reads. */
  avg12ByPlayer?: Record<string, number | null>;
};

export type H2hDoc = {
  playerIds: [string, string];
  x01: Record<string, number>;
  cricket: Record<string, number>;
  games: number;
  lastPlayedAt?: string;
  recentMatches?: H2hRecentEncounter[];
};

/** Sorted pair id: smallerUid_largerUid */
export const h2hPairId = (uidA: string, uidB: string): string => {
  const [a, b] = [uidA, uidB].sort();
  return `${a}_${b}`;
};

export const sortedPair = (uidA: string, uidB: string): [string, string] => {
  const sorted = [uidA, uidB].sort() as [string, string];
  return sorted;
};

export const emptyH2hDoc = (uidA: string, uidB: string): H2hDoc => {
  const [a, b] = sortedPair(uidA, uidB);
  return {
    playerIds: [a, b],
    x01: { [a]: 0, [b]: 0 },
    cricket: { [a]: 0, [b]: 0 },
    games: 0,
    recentMatches: [],
  };
};

/** 1v1 non-bot match that counts toward H2H. */
export const isEligibleH2hMatch = (
  match: Pick<MatchSummary, 'playerIds' | 'winnerId' | 'isBotMatch'>
): boolean => {
  if (match.isBotMatch) return false;
  if (!match.winnerId) return false;
  if (!Array.isArray(match.playerIds) || match.playerIds.length !== 2) return false;
  const [p1, p2] = match.playerIds;
  if (!isPersistedPlayerId(p1) || !isPersistedPlayerId(p2)) return false;
  return match.winnerId === p1 || match.winnerId === p2;
};

export const winsForPlayer = (
  h2h: H2hDoc | null | undefined,
  playerId: string,
  mode?: WlMode
): { x01: number; cricket: number; total: number } => {
  if (!h2h) return { x01: 0, cricket: 0, total: 0 };
  const x01 = h2h.x01?.[playerId] ?? 0;
  const cricket = h2h.cricket?.[playerId] ?? 0;
  if (mode === 'x01') return { x01, cricket: 0, total: x01 };
  if (mode === 'cricket') return { x01: 0, cricket, total: cricket };
  return { x01, cricket, total: x01 + cricket };
};

export const encounterFromMatch = (
  match: MatchSummary
): H2hRecentEncounter => {
  const avg12ByPlayer: Record<string, number | null> = {};
  const isCricket =
    match.mode === GameMode.CRICKET || wlModeFromMatch(match.mode) === 'cricket';

  if (!isCricket && Array.isArray(match.history) && match.history.length > 0) {
    const checkoutMode = (match as MatchSummary & { checkoutMode?: 'Any' | 'Double' | 'Master' })
      .checkoutMode ?? 'Any';
    for (const playerId of match.playerIds) {
      const turns = match.history.filter((t) => t.playerId === playerId);
      avg12ByPlayer[playerId] = computeX01TurnAverages(turns, checkoutMode).avg12;
    }
  }

  return {
    id: match.id,
    date: match.date,
    mode: match.mode,
    winnerId: match.winnerId || '',
    playerIds: match.playerIds,
    playerNames: match.playerNames ?? [],
    finalScores: (match.finalScores ?? []).map((fs) => ({
      playerId: fs.playerId,
      name: fs.name ?? '',
      score: fs.score,
    })),
    ...(Object.keys(avg12ByPlayer).length > 0 ? { avg12ByPlayer } : {}),
  };
};

export const prependRecentEncounter = (
  existing: H2hRecentEncounter[] | undefined,
  encounter: H2hRecentEncounter,
  limitCount = H2H_RECENT_LIMIT
): H2hRecentEncounter[] => {
  const withoutDup = (existing ?? []).filter((e) => e.id !== encounter.id);
  return [encounter, ...withoutDup]
    .sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    )
    .slice(0, limitCount);
};

export const applyMatchToH2hDoc = (
  docData: H2hDoc,
  match: Pick<MatchSummary, 'mode' | 'winnerId' | 'date'>
): H2hDoc => {
  const mode = wlModeFromMatch(match.mode);
  const winnerId = match.winnerId;
  if (!winnerId) return docData;
  const matchDate = match.date || '';
  const prevDate = docData.lastPlayedAt || '';
  const lastPlayedAt =
    matchDate && (!prevDate || new Date(matchDate) >= new Date(prevDate))
      ? matchDate
      : docData.lastPlayedAt;
  const next: H2hDoc = {
    ...docData,
    x01: { ...docData.x01 },
    cricket: { ...docData.cricket },
    games: (docData.games ?? 0) + 1,
    lastPlayedAt,
    recentMatches: docData.recentMatches ? [...docData.recentMatches] : [],
  };
  if (mode === 'cricket') {
    next.cricket[winnerId] = (next.cricket[winnerId] ?? 0) + 1;
  } else {
    next.x01[winnerId] = (next.x01[winnerId] ?? 0) + 1;
  }
  return next;
};

/**
 * Increment H2H for a finished 1v1 match. Safe to call after match save.
 * Keeps the last {@link H2H_RECENT_LIMIT} encounters on the pair doc (no list reads later).
 */
export const incrementH2hForMatch = async (
  match: MatchSummary
): Promise<void> => {
  if (!isEligibleH2hMatch(match)) return;
  const [p1, p2] = match.playerIds;
  const pairId = h2hPairId(p1, p2);
  const [a, b] = sortedPair(p1, p2);
  const ref = doc(db, 'h2h', pairId);
  const encounter = encounterFromMatch(match);

  const snap = await getDoc(ref);
  if (!snap.exists()) {
    const filled = applyMatchToH2hDoc(emptyH2hDoc(a, b), match);
    filled.recentMatches = [encounter];
    await setDoc(ref, filled);
    return;
  }

  const prev = { ...emptyH2hDoc(a, b), ...snap.data() } as H2hDoc;
  const next = applyMatchToH2hDoc(prev, match);
  next.recentMatches = prependRecentEncounter(prev.recentMatches, encounter);
  await setDoc(ref, next);
};

export const fetchH2hDoc = async (
  uidA: string,
  uidB: string
): Promise<H2hDoc | null> => {
  if (!uidA || !uidB || uidA === uidB) return null;
  const snap = await getDoc(doc(db, 'h2h', h2hPairId(uidA, uidB)));
  if (!snap.exists()) return null;
  return { ...emptyH2hDoc(uidA, uidB), ...snap.data() } as H2hDoc;
};

export const buildH2hFromMatches = (
  matches: MatchSummary[]
): Record<string, H2hDoc> => {
  const byPair: Record<string, H2hDoc> = {};
  const recentByPair: Record<string, H2hRecentEncounter[]> = {};

  for (const match of matches) {
    if (!isEligibleH2hMatch(match)) continue;
    const [p1, p2] = match.playerIds;
    const pairId = h2hPairId(p1, p2);
    if (!byPair[pairId]) byPair[pairId] = emptyH2hDoc(p1, p2);
    byPair[pairId] = applyMatchToH2hDoc(byPair[pairId], match);
    recentByPair[pairId] = prependRecentEncounter(
      recentByPair[pairId],
      encounterFromMatch(match)
    );
  }

  for (const pairId of Object.keys(byPair)) {
    byPair[pairId].recentMatches = recentByPair[pairId] ?? [];
  }

  return byPair;
};

/**
 * One-shot backfill: rebuild all h2h docs from matches (1v1 only).
 */
export const recalculateAllH2h = async (): Promise<{
  pairsUpdated: number;
  pairsFailed: number;
  matchesScanned: number;
  failedPairIds: string[];
}> => {
  const snaps = await getDocs(collection(db, 'matches'));
  const matches: MatchSummary[] = snaps.docs.map(
    (d) => ({ ...d.data(), id: d.id } as MatchSummary)
  );

  const byPair = buildH2hFromMatches(matches);
  const pairIds = Object.keys(byPair);
  const failedPairIds: string[] = [];

  const results = await Promise.all(
    pairIds.map(async (pairId) => {
      try {
        await setDoc(doc(db, 'h2h', pairId), byPair[pairId]);
        return true;
      } catch (e) {
        console.error(`Failed to write h2h/${pairId}:`, e);
        failedPairIds.push(pairId);
        return false;
      }
    })
  );

  return {
    pairsUpdated: results.filter(Boolean).length,
    pairsFailed: failedPairIds.length,
    matchesScanned: matches.length,
    failedPairIds,
  };
};

/** Shared tournament placements from two players' tournamentResults. */
export const sharedTournamentPlacements = (
  resultsA: Array<{ tournamentId: string; date: string; place: number }> | undefined,
  resultsB: Array<{ tournamentId: string; date: string; place: number }> | undefined,
  uidA: string,
  uidB: string
): Array<{
  tournamentId: string;
  date: string;
  places: Record<string, number>;
}> => {
  if (!resultsA?.length || !resultsB?.length) return [];
  const bById = new Map(resultsB.map((r) => [r.tournamentId, r]));
  const shared: Array<{
    tournamentId: string;
    date: string;
    places: Record<string, number>;
  }> = [];

  for (const a of resultsA) {
    const b = bById.get(a.tournamentId);
    if (!b) continue;
    shared.push({
      tournamentId: a.tournamentId,
      date: a.date,
      places: { [uidA]: a.place, [uidB]: b.place },
    });
  }

  return shared.sort(
    (x, y) => new Date(x.date).getTime() - new Date(y.date).getTime()
  );
};
