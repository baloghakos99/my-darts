import { collection, doc, getDocs, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { GameMode, MatchSummary } from '../types';
import { isGuestPlayerId } from './winStreak';
import { isBotPlayerId } from '../types';

export type WlCount = { w: number; l: number };

export type WlMonthBucket = {
  x01?: WlCount;
  cricket?: WlCount;
};

/** year → month (01-12) → mode → wins/losses */
export type WlByMonth = Record<string, Record<string, WlMonthBucket>>;

export type WlMode = 'x01' | 'cricket';

export const emptyWlCount = (): WlCount => ({ w: 0, l: 0 });

export const wlModeFromMatch = (mode: GameMode | string): WlMode =>
  mode === GameMode.CRICKET || mode === 'Cricket' ? 'cricket' : 'x01';

export const yearMonthFromDate = (
  dateStr: string | undefined
): { year: string; month: string } | null => {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  return {
    year: String(d.getFullYear()),
    month: String(d.getMonth() + 1).padStart(2, '0'),
  };
};

const ensureBucket = (
  wl: WlByMonth,
  year: string,
  month: string,
  mode: WlMode
): WlCount => {
  if (!wl[year]) wl[year] = {};
  if (!wl[year][month]) wl[year][month] = {};
  if (!wl[year][month][mode]) wl[year][month][mode] = emptyWlCount();
  return wl[year][month][mode]!;
};

/** Apply one finished match to a player's wlByMonth (mutates and returns). */
export const applyMatchResultToWlByMonth = (
  wl: WlByMonth,
  match: Pick<MatchSummary, 'date' | 'mode' | 'winnerId' | 'isBotMatch'>,
  playerId: string
): WlByMonth => {
  if (match.isBotMatch) return wl;
  const ym = yearMonthFromDate(match.date);
  if (!ym) return wl;
  const mode = wlModeFromMatch(match.mode);
  const bucket = ensureBucket(wl, ym.year, ym.month, mode);
  if (match.winnerId === playerId) bucket.w += 1;
  else bucket.l += 1;
  return wl;
};

export const sumModeWl = (
  wl: WlByMonth | undefined | null,
  mode: WlMode,
  year?: number
): WlCount => {
  let w = 0;
  let l = 0;
  if (!wl) return { w, l };
  const years =
    year != null ? [String(year)] : Object.keys(wl);
  for (const y of years) {
    const months = wl[y];
    if (!months) continue;
    for (const monthKey of Object.keys(months)) {
      const bucket = months[monthKey]?.[mode];
      if (!bucket) continue;
      w += bucket.w ?? 0;
      l += bucket.l ?? 0;
    }
  }
  return { w, l };
};

/** Month rows for a given year+mode (for charts). */
export const monthlyWlForYear = (
  wl: WlByMonth | undefined | null,
  mode: WlMode,
  year: number
): Array<{ month: string; monthIndex: number; wins: number; losses: number }> => {
  const yearKey = String(year);
  const months = wl?.[yearKey];
  if (!months) return [];
  return Object.keys(months)
    .sort()
    .map((month) => {
      const bucket = months[month]?.[mode];
      return {
        month,
        monthIndex: parseInt(month, 10) - 1,
        wins: bucket?.w ?? 0,
        losses: bucket?.l ?? 0,
      };
    })
    .filter((m) => m.wins + m.losses > 0);
};

export const isPersistedPlayerId = (id: string): boolean =>
  !!id && !isGuestPlayerId(id) && !isBotPlayerId(id);

/**
 * Build wlByMonth for every non-guest/non-bot player found in matches.
 * Bot matches are skipped.
 */
export const buildWlByMonthFromMatches = (
  matches: MatchSummary[]
): Record<string, WlByMonth> => {
  const byPlayer: Record<string, WlByMonth> = {};

  for (const match of matches) {
    if (match.isBotMatch) continue;
    if (!Array.isArray(match.playerIds) || match.playerIds.length < 2) continue;
    if (!match.winnerId) continue;

    for (const playerId of match.playerIds) {
      if (!isPersistedPlayerId(playerId)) continue;
      if (!byPlayer[playerId]) byPlayer[playerId] = {};
      applyMatchResultToWlByMonth(byPlayer[playerId], match, playerId);
    }
  }

  return byPlayer;
};

/**
 * One-shot backfill: read all matches, replace each user's wlByMonth.
 * Super-admin only — expensive (reads entire matches collection once).
 */
export const recalculateAllWlByMonth = async (): Promise<{
  playersUpdated: number;
  playersFailed: number;
  matchesScanned: number;
  failedPlayerIds: string[];
}> => {
  const snaps = await getDocs(collection(db, 'matches'));
  const matches: MatchSummary[] = snaps.docs.map(
    (d) => ({ ...d.data(), id: d.id } as MatchSummary)
  );

  const byPlayer = buildWlByMonthFromMatches(matches);
  const playerIds = Object.keys(byPlayer);
  const failedPlayerIds: string[] = [];

  const results = await Promise.all(
    playerIds.map(async (playerId) => {
      const userRef = doc(db, 'users', playerId);
      try {
        await updateDoc(userRef, { wlByMonth: byPlayer[playerId] });
        return true;
      } catch (e) {
        console.error(`Failed to write wlByMonth for ${playerId}:`, e);
        failedPlayerIds.push(playerId);
        return false;
      }
    })
  );

  const playersUpdated = results.filter(Boolean).length;
  return {
    playersUpdated,
    playersFailed: failedPlayerIds.length,
    matchesScanned: matches.length,
    failedPlayerIds,
  };
};

/** Firestore nested field path for incrementing one W/L cell. */
export const wlIncrementPath = (
  year: string,
  month: string,
  mode: WlMode,
  field: 'w' | 'l'
): string => `wlByMonth.${year}.${month}.${mode}.${field}`;
