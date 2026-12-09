import { describe, expect, it } from 'vitest';
import { GameMode, MatchSummary } from '../types';
import {
  applyBotMatchToBotStats,
  botStatsToSortedRecords,
  buildBotStatsFromMatches,
} from './botStats';

const match = (
  partial: Partial<MatchSummary> &
    Pick<MatchSummary, 'playerIds' | 'winnerId' | 'date' | 'mode'>
): MatchSummary =>
  ({
    id: partial.id ?? 'm1',
    playerNames: [],
    winnerName: '',
    finalScores: partial.finalScores ?? [],
    ...partial,
  }) as MatchSummary;

describe('botStats', () => {
  it('aggregates user/bot wins per bot band', () => {
    const matches = [
      match({
        id: '1',
        date: '2026-03-10T12:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['human', 'bot_40_45'],
        winnerId: 'human',
        isBotMatch: true,
        botAvgMin: 40,
        botAvgMax: 45,
      }),
      match({
        id: '2',
        date: '2026-03-11T12:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['human', 'bot_40_45'],
        winnerId: 'bot_40_45',
        isBotMatch: true,
        botAvgMin: 40,
        botAvgMax: 45,
      }),
      match({
        id: '3',
        date: '2026-03-12T12:00:00.000Z',
        mode: GameMode.X01_501,
        playerIds: ['human', 'bot_70_75'],
        winnerId: 'human',
        isBotMatch: true,
        botAvgMin: 70,
        botAvgMax: 75,
      }),
      match({
        id: 'human',
        date: '2026-03-13T12:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['human', 'friend'],
        winnerId: 'human',
      }),
    ];

    const byPlayer = buildBotStatsFromMatches(matches);
    expect(Object.keys(byPlayer)).toEqual(['human']);

    const records = botStatsToSortedRecords(byPlayer.human);
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({
      botId: 'bot_40_45',
      userWins: 1,
      botWins: 1,
      played: 2,
      avgMin: 40,
      avgMax: 45,
    });
    expect(records[1]).toMatchObject({
      botId: 'bot_70_75',
      userWins: 1,
      botWins: 0,
      played: 1,
    });
  });

  it('ignores non-bot matches and guest humans', () => {
    const stats = applyBotMatchToBotStats(
      {},
      match({
        date: '2026-01-01T00:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['a', 'b'],
        winnerId: 'a',
      }),
      'a'
    );
    expect(stats).toEqual({});

    const byPlayer = buildBotStatsFromMatches([
      match({
        date: '2026-01-01T00:00:00.000Z',
        mode: GameMode.X01_301,
        playerIds: ['guest_1', 'bot_40_45'],
        winnerId: 'guest_1',
        isBotMatch: true,
        botAvgMin: 40,
        botAvgMax: 45,
      }),
    ]);
    expect(byPlayer).toEqual({});
  });
});
