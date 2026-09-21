
import { GameMode, PlayerScore, Hit, CheckoutMode, CricketMode } from '../types';

export const CRICKET_NUMBERS = [20, 19, 18, 17, 16, 15, 25];

export const calculateHitValue = (hit: Hit): number => {
  return hit.value * hit.multiplier;
};

// --- X01 Logic ---

export const calculateX01Remaining = (currentScore: number, hits: Hit[]): number => {
  const turnTotal = hits.reduce((sum, hit) => sum + calculateHitValue(hit), 0);
  return currentScore - turnTotal;
};

/** Scores that cannot be finished under double-out with ≤3 darts. */
const IMPOSSIBLE_DOUBLE_OUTS = new Set([159, 162, 163, 165, 166, 168, 169]);

/** True if `score` can be checked out under Double Out (2–170 except bogey numbers). */
export const isValidDoubleOutCheckout = (score: number): boolean => {
  if (score < 2 || score > 170) return false;
  return !IMPOSSIBLE_DOUBLE_OUTS.has(score);
};

export const checkX01Bust = (startScore: number, hits: Hit[], checkoutMode: CheckoutMode = 'Any'): boolean => {
  const remaining = calculateX01Remaining(startScore, hits);
  
  // Universal rule: Cannot go below 0
  if (remaining < 0) return true;

  // Double Out Rules
  if (checkoutMode === 'Double') {
      // Cannot leave 1 (impossible to double out)
      if (remaining === 1) return true;

      // If 0 reached, last dart MUST be a double (or a valid round-total checkout)
      if (remaining === 0) {
          const lastHit = hits[hits.length - 1];
          if (!lastHit) return true;

          // Round/per-turn input: one number for up to 3 darts — accept if start was checkable
          if (lastHit.isTurnScore) {
              return !isValidDoubleOutCheckout(startScore);
          }

          // Note: In our app, Bull(50) is stored as value:25, multiplier:2. 
          // So checking multiplier === 2 covers D1-D20 and Bull.
          if (lastHit.multiplier !== 2) {
              return true;
          }
      }
  }

  return false; 
};

// --- Cricket Logic ---

export const processCricketHit = (
  gameState: PlayerScore[],
  currentPlayerId: string,
  hit: Hit,
  cricketMode: CricketMode = 'Standard'
): PlayerScore[] => {
  // Clone state
  const newState = JSON.parse(JSON.stringify(gameState)) as PlayerScore[];
  const playerIndex = newState.findIndex((p) => p.playerId === currentPlayerId);
  if (playerIndex === -1) return newState;

  const player = newState[playerIndex];
  const targetNumber = hit.isBull ? 25 : hit.value;

  // Only relevant numbers count in Cricket
  if (!CRICKET_NUMBERS.includes(targetNumber)) {
    return newState;
  }

  let marksToAdd = hit.multiplier;

  // Add marks
  const currentMarks = player.cricketMarks[targetNumber] || 0;
  
  // Logic: fill up to 3 marks. Any overflow is points.
  
  // Calculate how many marks are needed to close (reach 3)
  const neededToClose = Math.max(0, 3 - currentMarks);
  
  // Marks used to close
  const marksConsuming = Math.min(marksToAdd, neededToClose);
  
  // Update marks
  player.cricketMarks[targetNumber] = (player.cricketMarks[targetNumber] || 0) + marksToAdd;
  
  // Remaining marks are for points
  let pointsMarks = marksToAdd - marksConsuming;
  
  // If the player already had 3+ marks, all hits are potential points
  if (currentMarks >= 3) {
     pointsMarks = marksToAdd;
  }

  // Check if we should award points
  if (pointsMarks > 0) {
    // Check if ALL other players have closed this number
    const allClosed = newState.every((p) => {
      const pMarks = p.cricketMarks[targetNumber] || 0;
      return pMarks >= 3;
    });

    if (!allClosed) {
      if (cricketMode === 'Standard') {
         // Standard: Award points to SELF
         player.currentScore += pointsMarks * targetNumber;
      } else {
         // Cut Throat: Award points to OPPONENTS who haven't closed
         newState.forEach(p => {
            if (p.playerId !== currentPlayerId) {
                const marks = p.cricketMarks[targetNumber] || 0;
                if (marks < 3) {
                    p.currentScore += pointsMarks * targetNumber;
                }
            }
         });
      }
    }
  }

  return newState;
};
