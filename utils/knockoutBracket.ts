import { Tournament, TournamentFormat, TournamentMatch } from '../types';

const defaultCreateId = () => Math.random().toString(36).substr(2, 9);

/**
 * When every match in the current cup knockout/final round is finished,
 * append the next round (paired winners). From semis (4→2) also adds bronze.
 */
export const generateNextKnockoutRoundIfNeeded = (
  currentMatches: TournamentMatch[],
  tournament: Tournament,
  createId: () => string = defaultCreateId
): TournamentMatch[] => {
  const format: TournamentFormat = tournament.format ?? 'league';
  if (format !== 'cup') return currentMatches;

  const knockoutMatches = currentMatches.filter(
    (m) => m.stage === 'knockout' || m.stage === 'final'
  );
  if (knockoutMatches.length === 0) return currentMatches;

  const existingRounds = knockoutMatches
    .map((m) => m.round ?? 1)
    .filter((r) => r != null);
  const currentMaxRound = existingRounds.length
    ? Math.max(...existingRounds)
    : 1;

  const currentRoundMatches = knockoutMatches.filter(
    (m) => (m.round ?? 1) === currentMaxRound
  );

  if (currentRoundMatches.some((m) => m.status !== 'finished')) {
    return currentMatches;
  }

  const nextRound = currentMaxRound + 1;

  const hasNextRound = knockoutMatches.some(
    (m) =>
      (m.round ?? 1) === nextRound &&
      (m.stage === 'knockout' || m.stage === 'final')
  );
  if (hasNextRound) return currentMatches;

  const winners: string[] = [];
  const losers: string[] = [];

  currentRoundMatches.forEach((m) => {
    if (!m.winnerId) return;
    winners.push(m.winnerId);
    const loserId = m.player1Id === m.winnerId ? m.player2Id : m.player1Id;
    losers.push(loserId);
  });

  if (winners.length < 2) {
    return currentMatches;
  }

  const nextRoundMatches: TournamentMatch[] = [];
  const isNextRoundFinal = winners.length === 2;
  const half = winners.length / 2;

  for (let i = 0; i < half; i++) {
    nextRoundMatches.push({
      id: createId(),
      player1Id: winners[i],
      player2Id: winners[winners.length - 1 - i],
      status: 'pending',
      winnerId: null,
      stage: isNextRoundFinal ? 'final' : 'knockout',
      round: nextRound,
    });
  }

  // Semis (4 remaining) → final: also create bronze match.
  if (winners.length === 2 && losers.length === 2) {
    nextRoundMatches.push({
      id: createId(),
      player1Id: losers[0],
      player2Id: losers[1],
      status: 'pending',
      winnerId: null,
      stage: 'bronze',
      round: nextRound,
    });
  }

  if (nextRoundMatches.length === 0) return currentMatches;
  return [...currentMatches, ...nextRoundMatches];
};
