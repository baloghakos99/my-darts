import { collection, doc, getDocs, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Tournament } from '../types';
import { getStandingPlace } from './leagueStandings';
import { isPersistedPlayerId } from './wlByMonth';

export type TournamentResultEntry = {
  tournamentId: string;
  date: string;
  place: number;
  tournamentAvg12?: number;
  winnerOnly?: boolean;
};

export type TournamentPodiumStats = {
  tournamentsPlayed: number;
  first: number;
  second: number;
  third: number;
  medalPoints: number;
  medalIndex: number;
};

export const filterTournamentResults = (
  results: TournamentResultEntry[] | undefined | null,
  opts?: { year?: number | 'all'; pubCounterOnly?: boolean }
): TournamentResultEntry[] => {
  if (!results?.length) return [];
  const year = opts?.year;
  const pubOnly = opts?.pubCounterOnly === true;
  return results.filter((r) => {
    if (pubOnly && !r.winnerOnly) return false;
    if (year != null && year !== 'all') {
      const y = new Date(r.date).getFullYear();
      if (y !== year) return false;
    }
    return typeof r.place === 'number' && r.place > 0;
  });
};

export const summarizeTournamentResults = (
  results: TournamentResultEntry[] | undefined | null,
  opts?: { year?: number | 'all'; pubCounterOnly?: boolean }
): TournamentPodiumStats => {
  const filtered = filterTournamentResults(results, opts);
  let first = 0;
  let second = 0;
  let third = 0;
  for (const r of filtered) {
    if (r.place === 1) first++;
    else if (r.place === 2) second++;
    else if (r.place === 3) third++;
  }
  const tournamentsPlayed = filtered.length;
  const medalPoints = first * 3 + second * 2 + third * 1;
  const medalIndex =
    tournamentsPlayed > 0 ? medalPoints / tournamentsPlayed : 0;
  return { tournamentsPlayed, first, second, third, medalPoints, medalIndex };
};

/** Chronological series for placement / avg charts. */
export const tournamentResultSeries = (
  results: TournamentResultEntry[] | undefined | null,
  opts?: { year?: number | 'all'; pubCounterOnly?: boolean }
): TournamentResultEntry[] => {
  return filterTournamentResults(results, opts)
    .slice()
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
};

export const uniqueLabelsForSeries = <T extends { label: string }>(
  items: T[]
): Array<T & { label: string }> => {
  const counts = new Map<string, number>();
  return items.map((item) => {
    const count = (counts.get(item.label) ?? 0) + 1;
    counts.set(item.label, count);
    const uniqueLabel = count === 1 ? item.label : `${item.label} (${count})`;
    return { ...item, label: uniqueLabel };
  });
};

export const entryFromTournamentForPlayer = (
  tournament: Tournament,
  playerId: string
): TournamentResultEntry | null => {
  if (tournament.status !== 'finished') return null;
  if (!tournament.playerIds?.includes(playerId)) return null;
  if (!isPersistedPlayerId(playerId)) return null;

  const place = getStandingPlace(tournament.standings, playerId);
  if (place == null) return null;

  const standing = tournament.standings?.find((s) => s.playerId === playerId);
  const entry: TournamentResultEntry = {
    tournamentId: tournament.id,
    date: tournament.dateFinished ?? tournament.dateCreated,
    place,
  };
  if (standing?.tournamentAvg12 != null) {
    entry.tournamentAvg12 = standing.tournamentAvg12;
  }
  if (tournament.winnerOnly) {
    entry.winnerOnly = true;
  }
  return entry;
};

/**
 * Build tournamentResults arrays for every persisted player in finished tournaments.
 * Dedupes by tournamentId (last write wins if duplicates).
 */
export const buildTournamentResultsFromTournaments = (
  tournaments: Tournament[]
): Record<string, TournamentResultEntry[]> => {
  const byPlayer = new Map<string, Map<string, TournamentResultEntry>>();

  for (const t of tournaments) {
    if (t.status !== 'finished') continue;
    for (const playerId of t.playerIds ?? []) {
      const entry = entryFromTournamentForPlayer(t, playerId);
      if (!entry) continue;
      if (!byPlayer.has(playerId)) byPlayer.set(playerId, new Map());
      byPlayer.get(playerId)!.set(entry.tournamentId, entry);
    }
  }

  const out: Record<string, TournamentResultEntry[]> = {};
  for (const [playerId, map] of byPlayer) {
    out[playerId] = Array.from(map.values()).sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }
  return out;
};

/**
 * One-shot backfill: read all tournaments, replace each user's tournamentResults.
 * Requires super-admin rules for writing other users' docs.
 */
export const recalculateAllTournamentResults = async (): Promise<{
  playersUpdated: number;
  playersFailed: number;
  tournamentsScanned: number;
  failedPlayerIds: string[];
}> => {
  const snaps = await getDocs(collection(db, 'tournaments'));
  const tournaments: Tournament[] = snaps.docs.map(
    (d) => ({ ...d.data(), id: d.id } as Tournament)
  );

  const byPlayer = buildTournamentResultsFromTournaments(tournaments);
  const playerIds = Object.keys(byPlayer);
  const failedPlayerIds: string[] = [];

  const results = await Promise.all(
    playerIds.map(async (playerId) => {
      const userRef = doc(db, 'users', playerId);
      try {
        await updateDoc(userRef, { tournamentResults: byPlayer[playerId] });
        return true;
      } catch (e) {
        console.error(`Failed to write tournamentResults for ${playerId}:`, e);
        failedPlayerIds.push(playerId);
        return false;
      }
    })
  );

  return {
    playersUpdated: results.filter(Boolean).length,
    playersFailed: failedPlayerIds.length,
    tournamentsScanned: tournaments.length,
    failedPlayerIds,
  };
};
