import { MatchSummary } from '../types';

/** Matches used for cup seeding win-rate ranking. */
export const CUP_SEEDING_RECENT_MATCHES = 15;

export type RecentWinStats = {
  games: number;
  wins: number;
  /** 0–1; 0 when the player has no recent eligible matches */
  winRate: number;
};

export type RankedPlayer<T extends { id: string }> = {
  player: T;
  seed: number;
  stats: RecentWinStats;
};

const isEligibleRankingMatch = (match: MatchSummary): boolean => {
  if (match.isBotMatch) return false;
  if (!match.winnerId) return false;
  if (!Array.isArray(match.playerIds) || match.playerIds.length < 2) return false;
  return true;
};

/**
 * Win rate over the player's most recent N eligible matches (newest first).
 * Bot practice matches are excluded.
 */
export const getRecentWinStats = (
  playerId: string,
  matchHistory: MatchSummary[],
  recentCount = CUP_SEEDING_RECENT_MATCHES
): RecentWinStats => {
  const recent = matchHistory
    .filter(
      (m) => isEligibleRankingMatch(m) && m.playerIds.includes(playerId)
    )
    .slice()
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, recentCount);

  const games = recent.length;
  const wins = recent.filter((m) => m.winnerId === playerId).length;
  return {
    games,
    wins,
    winRate: games > 0 ? wins / games : 0,
  };
};

/**
 * Rank players by last-N win rate (desc), then games played (desc), then id for stability.
 */
export const rankPlayersByRecentWinRate = <T extends { id: string }>(
  players: T[],
  matchHistory: MatchSummary[],
  recentCount = CUP_SEEDING_RECENT_MATCHES
): RankedPlayer<T>[] => {
  const withStats = players.map((player) => ({
    player,
    stats: getRecentWinStats(player.id, matchHistory, recentCount),
  }));

  withStats.sort((a, b) => {
    if (b.stats.winRate !== a.stats.winRate) {
      return b.stats.winRate - a.stats.winRate;
    }
    if (b.stats.games !== a.stats.games) {
      return b.stats.games - a.stats.games;
    }
    return a.player.id.localeCompare(b.player.id);
  });

  return withStats.map((entry, index) => ({
    ...entry,
    seed: index + 1,
  }));
};

/** Round-robin group letter for seed index (0-based): A, B, C, … */
export const groupLetterForSeedIndex = (
  seedIndex: number,
  groupCount: number
): string => {
  if (groupCount <= 0) return '?';
  return String.fromCharCode(65 + (seedIndex % groupCount));
};
