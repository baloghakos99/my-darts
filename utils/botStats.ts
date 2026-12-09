import { collection, doc, getDocs, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { MatchSummary, getBotAvgBand, isBotPlayerId } from '../types';
import { isPersistedPlayerId } from './wlByMonth';

export type BotStatEntry = {
  botId: string;
  botName: string;
  avgMin: number | null;
  avgMax: number | null;
  userWins: number;
  botWins: number;
  played: number;
};

/** Keyed by bot player id (`bot_40_45`). */
export type BotStats = Record<string, BotStatEntry>;

export const emptyBotStatEntry = (
  botId: string,
  avgMin: number | null = null,
  avgMax: number | null = null,
  botName?: string
): BotStatEntry => ({
  botId,
  botName:
    botName ||
    (avgMin != null && avgMax != null ? getBotAvgBand(avgMin, avgMax).name : 'Bot'),
  avgMin,
  avgMax,
  userWins: 0,
  botWins: 0,
  played: 0,
});

export const resolveBotFromMatch = (
  match: Pick<MatchSummary, 'playerIds' | 'botAvgMin' | 'botAvgMax' | 'finalScores'>
): {
  botId: string;
  avgMin: number | null;
  avgMax: number | null;
  botName: string;
} | null => {
  const botId = match.playerIds?.find((id) => isBotPlayerId(id));
  if (!botId) return null;

  const avgMin = typeof match.botAvgMin === 'number' ? match.botAvgMin : null;
  const avgMax = typeof match.botAvgMax === 'number' ? match.botAvgMax : null;
  const scoreName = match.finalScores?.find((fs) => fs.playerId === botId)?.name;
  const bandName =
    avgMin != null && avgMax != null ? getBotAvgBand(avgMin, avgMax).name : null;

  return {
    botId,
    avgMin,
    avgMax,
    botName: scoreName || bandName || 'Bot',
  };
};

/** Apply one finished bot match to a human player's botStats (mutates and returns). */
export const applyBotMatchToBotStats = (
  stats: BotStats,
  match: Pick<
    MatchSummary,
    'isBotMatch' | 'playerIds' | 'winnerId' | 'botAvgMin' | 'botAvgMax' | 'finalScores'
  >,
  humanPlayerId: string
): BotStats => {
  if (!match.isBotMatch) return stats;
  if (!match.winnerId || !match.playerIds?.includes(humanPlayerId)) return stats;

  const bot = resolveBotFromMatch(match);
  if (!bot) return stats;

  const existing = stats[bot.botId] ?? emptyBotStatEntry(bot.botId, bot.avgMin, bot.avgMax, bot.botName);
  existing.played += 1;
  if (match.winnerId === humanPlayerId) existing.userWins += 1;
  else if (match.winnerId === bot.botId) existing.botWins += 1;

  if (!existing.botName || existing.botName === 'Bot') existing.botName = bot.botName;
  if (existing.avgMin == null && bot.avgMin != null) existing.avgMin = bot.avgMin;
  if (existing.avgMax == null && bot.avgMax != null) existing.avgMax = bot.avgMax;

  stats[bot.botId] = existing;
  return stats;
};

export const botStatsToSortedRecords = (stats: BotStats | undefined | null): BotStatEntry[] => {
  if (!stats) return [];
  return Object.values(stats)
    .filter((e) => e && e.played > 0)
    .sort((a, b) => {
      if (b.played !== a.played) return b.played - a.played;
      return (a.botName || '').localeCompare(b.botName || '');
    });
};

/**
 * Build botStats for every human player found in bot matches.
 */
export const buildBotStatsFromMatches = (
  matches: MatchSummary[]
): Record<string, BotStats> => {
  const byPlayer: Record<string, BotStats> = {};

  for (const match of matches) {
    if (!match.isBotMatch) continue;
    if (!Array.isArray(match.playerIds) || !match.winnerId) continue;

    for (const playerId of match.playerIds) {
      if (!isPersistedPlayerId(playerId)) continue;
      if (!byPlayer[playerId]) byPlayer[playerId] = {};
      applyBotMatchToBotStats(byPlayer[playerId], match, playerId);
    }
  }

  return byPlayer;
};

/**
 * One-shot backfill: read all matches, replace each user's botStats.
 * Super-admin only — expensive (reads entire matches collection once).
 */
export const recalculateAllBotStats = async (): Promise<{
  playersUpdated: number;
  playersFailed: number;
  matchesScanned: number;
  botMatchesFound: number;
  failedPlayerIds: string[];
}> => {
  const snaps = await getDocs(collection(db, 'matches'));
  const matches: MatchSummary[] = snaps.docs.map(
    (d) => ({ ...d.data(), id: d.id } as MatchSummary)
  );
  const botMatchesFound = matches.filter((m) => m.isBotMatch).length;

  const byPlayer = buildBotStatsFromMatches(matches);
  const playerIds = Object.keys(byPlayer);
  const failedPlayerIds: string[] = [];

  const results = await Promise.all(
    playerIds.map(async (playerId) => {
      const userRef = doc(db, 'users', playerId);
      try {
        await updateDoc(userRef, { botStats: byPlayer[playerId] });
        return true;
      } catch (e) {
        console.error(`Failed to write botStats for ${playerId}:`, e);
        failedPlayerIds.push(playerId);
        return false;
      }
    })
  );

  return {
    playersUpdated: results.filter(Boolean).length,
    playersFailed: failedPlayerIds.length,
    matchesScanned: matches.length,
    botMatchesFound,
    failedPlayerIds,
  };
};
