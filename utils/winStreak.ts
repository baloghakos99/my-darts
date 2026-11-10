import { collection, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { GameMode, MatchSummary } from '../types';

export type WinStreakResult = {
  bestWinStreak: number;
  currentWinStreak: number;
};

/** Matches that count toward win streak: 1v1 non-Cricket (X01 + winner-only). Bot practice excluded. */
export const isEligibleWinStreakMatch = (
  match: Pick<MatchSummary, 'mode' | 'playerIds' | 'winnerId' | 'isBotMatch'>
): boolean => {
  if (!match.winnerId) return false;
  if (match.isBotMatch) return false;
  if (match.mode === GameMode.CRICKET || match.mode === 'Cricket') return false;
  if (!Array.isArray(match.playerIds) || match.playerIds.length !== 2) return false;
  return true;
};

export const isGuestPlayerId = (playerId: string): boolean =>
  playerId.startsWith('guest_');

/**
 * Compute best + current win streak for a player from match history.
 * Pass matches in any order; they are sorted by date ascending.
 */
export const computeWinStreaksFromMatches = (
  matches: MatchSummary[],
  playerId: string
): WinStreakResult => {
  const eligible = matches
    .filter(
      (m) =>
        isEligibleWinStreakMatch(m) &&
        m.playerIds.includes(playerId)
    )
    .slice()
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  let current = 0;
  let best = 0;

  for (const match of eligible) {
    if (match.winnerId === playerId) {
      current += 1;
      if (current > best) best = current;
    } else {
      current = 0;
    }
  }

  return { bestWinStreak: best, currentWinStreak: current };
};

/**
 * Collect unique non-guest player IDs from matches that appear in eligible streak matches.
 */
export const collectStreakPlayerIds = (matches: MatchSummary[]): string[] => {
  const ids = new Set<string>();
  matches.forEach((m) => {
    if (!isEligibleWinStreakMatch(m)) return;
    m.playerIds.forEach((id) => {
      if (id && !isGuestPlayerId(id)) ids.add(id);
    });
  });
  return Array.from(ids);
};

/**
 * Recalculate best/current win streaks for every non-guest player found in matches
 * and write results to users/{uid}.
 */
export const recalculateAllWinStreaks = async (): Promise<{ playersUpdated: number }> => {
  const snaps = await getDocs(collection(db, 'matches'));
  const matches: MatchSummary[] = snaps.docs.map(
    (d) => ({ ...d.data(), id: d.id } as MatchSummary)
  );

  const playerIds = collectStreakPlayerIds(matches);

  const results = await Promise.all(
    playerIds.map(async (playerId) => {
      const userRef = doc(db, 'users', playerId);
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists()) return false;

      const { bestWinStreak, currentWinStreak } = computeWinStreaksFromMatches(
        matches,
        playerId
      );
      await updateDoc(userRef, { bestWinStreak, currentWinStreak });
      return true;
    })
  );

  return { playersUpdated: results.filter(Boolean).length };
};
