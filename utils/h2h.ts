import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import { MatchSummary } from '../types';
import { isPersistedPlayerId, wlModeFromMatch, WlMode } from './wlByMonth';

export type H2hDoc = {
  playerIds: [string, string];
  x01: Record<string, number>;
  cricket: Record<string, number>;
  games: number;
  lastPlayedAt?: string;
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

export const applyMatchToH2hDoc = (
  docData: H2hDoc,
  match: Pick<MatchSummary, 'mode' | 'winnerId' | 'date'>
): H2hDoc => {
  const mode = wlModeFromMatch(match.mode);
  const winnerId = match.winnerId;
  if (!winnerId) return docData;
  const next: H2hDoc = {
    ...docData,
    x01: { ...docData.x01 },
    cricket: { ...docData.cricket },
    games: (docData.games ?? 0) + 1,
    lastPlayedAt: match.date || docData.lastPlayedAt,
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
 */
export const incrementH2hForMatch = async (
  match: Pick<MatchSummary, 'playerIds' | 'winnerId' | 'mode' | 'date' | 'isBotMatch'>
): Promise<void> => {
  if (!isEligibleH2hMatch(match)) return;
  const [p1, p2] = match.playerIds;
  const pairId = h2hPairId(p1, p2);
  const [a, b] = sortedPair(p1, p2);
  const ref = doc(db, 'h2h', pairId);
  const mode = wlModeFromMatch(match.mode);
  const winnerId = match.winnerId!;

  const snap = await getDoc(ref);
  if (!snap.exists()) {
    const base = emptyH2hDoc(a, b);
    const filled = applyMatchToH2hDoc(base, match);
    await setDoc(ref, filled);
    return;
  }

  await updateDoc(ref, {
    [`${mode}.${winnerId}`]: increment(1),
    games: increment(1),
    lastPlayedAt: match.date || new Date().toISOString(),
  });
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

  for (const match of matches) {
    if (!isEligibleH2hMatch(match)) continue;
    const [p1, p2] = match.playerIds;
    const pairId = h2hPairId(p1, p2);
    if (!byPair[pairId]) byPair[pairId] = emptyH2hDoc(p1, p2);
    byPair[pairId] = applyMatchToH2hDoc(byPair[pairId], match);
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
