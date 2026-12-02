import {
  CheckoutMode,
  CricketMode,
  GameMode,
  Hit,
  PlayerScore,
} from '../types';
import { checkX01Bust, CRICKET_NUMBERS, processCricketHit } from './scoring';

export type TurnResult = {
  updatedPlayers: PlayerScore[];
  winnerId: string | null;
  bust: boolean;
};

/**
 * Apply a visit's hits from a turn-start snapshot and return the resulting
 * player scores, whether the visit busted, and a winner if the match ends.
 */
export const calculateTurnResult = (
  startPlayers: PlayerScore[],
  hits: Hit[],
  mode: GameMode,
  turnIndex: number,
  checkoutMode: CheckoutMode = 'Any',
  cricketMode: CricketMode = 'Standard'
): TurnResult => {
  let tempPlayers: PlayerScore[] = JSON.parse(JSON.stringify(startPlayers));
  let bust = false;
  let winnerId: string | null = null;
  const currentPlayer = tempPlayers[turnIndex];
  const isCricket = mode === GameMode.CRICKET;

  if (isCricket) {
    hits.forEach((hit) => {
      tempPlayers = processCricketHit(
        tempPlayers,
        currentPlayer.playerId,
        hit,
        cricketMode
      );
    });
    const p = tempPlayers[turnIndex];
    const allClosed = CRICKET_NUMBERS.every(
      (num) => (p.cricketMarks[num] || 0) >= 3
    );
    if (allClosed) {
      const opponents = tempPlayers.filter((pl) => pl.playerId !== p.playerId);
      if (cricketMode === 'Standard') {
        const highestOpponentScore = opponents.reduce(
          (max, pl) => Math.max(max, pl.currentScore),
          0
        );
        // Standard: win when all numbers closed and score >= opponents.
        // New games keep scores at 0; check retained for legacy matches.
        if (p.currentScore >= highestOpponentScore) winnerId = p.playerId;
      } else if (opponents.length === 0) {
        winnerId = p.playerId;
      } else {
        const lowestOpponentScore = opponents.reduce(
          (min, pl) => Math.min(min, pl.currentScore),
          Number.MAX_SAFE_INTEGER
        );
        if (p.currentScore <= lowestOpponentScore) winnerId = p.playerId;
      }
    }
    // Enforce zero points for Standard Cricket after calculations.
    if (cricketMode === 'Standard') {
      tempPlayers.forEach((pl) => {
        pl.currentScore = 0;
      });
    }
  } else {
    const startScore = currentPlayer?.currentScore;
    bust = checkX01Bust(startScore, hits, checkoutMode);
    if (!bust) {
      const totalTurnScore = hits.reduce(
        (acc, h) => acc + h.value * h.multiplier,
        0
      );
      tempPlayers[turnIndex].currentScore -= totalTurnScore;
      if (tempPlayers[turnIndex].currentScore === 0) {
        winnerId = currentPlayer.playerId;
      }
    }
  }

  return { updatedPlayers: tempPlayers, winnerId, bust };
};
