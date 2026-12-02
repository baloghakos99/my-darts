import { beforeEach, describe, expect, it } from 'vitest';
import { generateNextKnockoutRoundIfNeeded } from './knockoutBracket';
import { GameMode, Tournament, TournamentMatch } from '../types';

let idSeq = 0;
const createId = () => `id-${++idSeq}`;

const cupTournament = (
  matches: TournamentMatch[],
  extras: Partial<Tournament> = {}
): Tournament => ({
  id: 't1',
  status: 'active',
  mode: GameMode.X01_501,
  playerIds: ['a', 'b', 'c', 'd'],
  matches,
  dateCreated: '2026-01-01',
  format: 'cup',
  stage: 'knockout',
  ...extras,
});

const match = (
  partial: Partial<TournamentMatch> &
    Pick<TournamentMatch, 'id' | 'player1Id' | 'player2Id'>
): TournamentMatch => ({
  status: 'pending',
  winnerId: null,
  stage: 'knockout',
  round: 1,
  ...partial,
});

describe('generateNextKnockoutRoundIfNeeded', () => {
  beforeEach(() => {
    idSeq = 0;
  });

  it('returns unchanged for league tournaments', () => {
    const matches = [
      match({ id: 'm1', player1Id: 'a', player2Id: 'b', status: 'finished', winnerId: 'a' }),
    ];
    const tournament = cupTournament(matches, { format: 'league' });
    expect(
      generateNextKnockoutRoundIfNeeded(matches, tournament, createId)
    ).toBe(matches);
  });

  it('does nothing while the current round has unfinished matches', () => {
    const matches = [
      match({ id: 's1', player1Id: 'a', player2Id: 'b', status: 'finished', winnerId: 'a' }),
      match({ id: 's2', player1Id: 'c', player2Id: 'd', status: 'active' }),
    ];
    const result = generateNextKnockoutRoundIfNeeded(
      matches,
      cupTournament(matches),
      createId
    );
    expect(result).toBe(matches);
  });

  it('creates final + bronze after both semis finish', () => {
    const matches = [
      match({
        id: 's1',
        player1Id: 'a',
        player2Id: 'b',
        status: 'finished',
        winnerId: 'a',
        round: 1,
      }),
      match({
        id: 's2',
        player1Id: 'c',
        player2Id: 'd',
        status: 'finished',
        winnerId: 'c',
        round: 1,
      }),
    ];
    const result = generateNextKnockoutRoundIfNeeded(
      matches,
      cupTournament(matches),
      createId
    );

    expect(result).toHaveLength(4);
    const final = result.find((m) => m.stage === 'final');
    const bronze = result.find((m) => m.stage === 'bronze');
    expect(final).toMatchObject({
      player1Id: 'a',
      player2Id: 'c',
      status: 'pending',
      round: 2,
    });
    expect(bronze).toMatchObject({
      player1Id: 'b',
      player2Id: 'd',
      status: 'pending',
      round: 2,
    });
  });

  it('does not regenerate if the next round already exists', () => {
    const matches = [
      match({
        id: 's1',
        player1Id: 'a',
        player2Id: 'b',
        status: 'finished',
        winnerId: 'a',
        round: 1,
      }),
      match({
        id: 's2',
        player1Id: 'c',
        player2Id: 'd',
        status: 'finished',
        winnerId: 'c',
        round: 1,
      }),
      match({
        id: 'f1',
        player1Id: 'a',
        player2Id: 'c',
        status: 'pending',
        stage: 'final',
        round: 2,
      }),
    ];
    const result = generateNextKnockoutRoundIfNeeded(
      matches,
      cupTournament(matches),
      createId
    );
    expect(result).toBe(matches);
  });

  it('does nothing after a finished final (only one winner)', () => {
    const matches = [
      match({
        id: 'f1',
        player1Id: 'a',
        player2Id: 'c',
        status: 'finished',
        winnerId: 'a',
        stage: 'final',
        round: 2,
      }),
    ];
    const result = generateNextKnockoutRoundIfNeeded(
      matches,
      cupTournament(matches),
      createId
    );
    expect(result).toBe(matches);
  });

  it('pairs quarterfinal winners into semis without bronze', () => {
    const matches = [
      match({ id: 'q1', player1Id: 'a', player2Id: 'b', status: 'finished', winnerId: 'a', round: 1 }),
      match({ id: 'q2', player1Id: 'c', player2Id: 'd', status: 'finished', winnerId: 'c', round: 1 }),
      match({ id: 'q3', player1Id: 'e', player2Id: 'f', status: 'finished', winnerId: 'e', round: 1 }),
      match({ id: 'q4', player1Id: 'g', player2Id: 'h', status: 'finished', winnerId: 'g', round: 1 }),
    ];
    const result = generateNextKnockoutRoundIfNeeded(
      matches,
      cupTournament(matches, {
        playerIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
      }),
      createId
    );

    const next = result.filter((m) => m.round === 2);
    expect(next).toHaveLength(2);
    expect(next.every((m) => m.stage === 'knockout')).toBe(true);
    expect(next.some((m) => m.stage === 'bronze')).toBe(false);
    // pairing: winners[i] vs winners[n-1-i] → a vs g, c vs e
    expect(next[0]).toMatchObject({ player1Id: 'a', player2Id: 'g' });
    expect(next[1]).toMatchObject({ player1Id: 'c', player2Id: 'e' });
  });
});
