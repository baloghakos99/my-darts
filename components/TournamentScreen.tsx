
import React, { useState, useEffect, useMemo } from 'react';
import { useGame } from '../context/GameContext';
import { GameMode, MatchSummary, Turn, TournamentFormat, TournamentStage } from '../types';
import { Button } from './Button';
import { Trophy, Play, CheckCircle2, Calendar, Trash2, Crown, ArrowLeftRight, GripVertical } from 'lucide-react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import {
  applyStandingOrderOverride,
  assignCompetitionPlaces,
  compareLeagueStandings,
  compareRecordOnly,
  findAdvancementCircularTies,
  findPodiumCircularTies,
} from '../utils/leagueStandings';

const getTurnScore = (turn: Turn) =>
  turn.hits.reduce((sum, hit) => sum + hit.value * hit.multiplier, 0);

const computeX01TurnAveragesForSummary = (summary: MatchSummary, playerId: string) => {
  if (!summary.history || summary.mode === GameMode.CRICKET) {
    return { avg9: null as number | null, avg12: null as number | null };
  }

  const turnsNewestFirst = summary.history.filter(t => t.playerId === playerId);
  if (!turnsNewestFirst.length) {
    return { avg9: null, avg12: null };
  }

  const turnsOldestFirst = [...turnsNewestFirst].reverse();
  // Bust visits count as 0 (including busted high scores like 180 from 150)
  const effectiveScores = turnsOldestFirst.map(turn =>
    turn.isBust ? 0 : getTurnScore(turn)
  );

  const scores9 = effectiveScores.slice(0, Math.min(effectiveScores.length, 3));
  const avg9 =
    scores9.length > 0
      ? scores9.reduce((sum, s) => sum + s, 0) / scores9.length
      : null;

  const scores12 = effectiveScores.slice(
    0,
    Math.min(effectiveScores.length, 4)
  );
  const avg12 =
    scores12.length > 0
      ? scores12.reduce((sum, s) => sum + s, 0) / scores12.length
      : null;

  return { avg9, avg12 };
};

export const TournamentScreen: React.FC = () => {
  const {
    activeTournament,
    startTournamentMatch,
    finishAndSaveTournament,
    saveStandingOrderOverride,
    generateTiebreakerMatches,
    startCupKnockoutStage,
    switchTournamentMatchWinner,
    quitTournament,
    matchHistory,
  } = useGame();
  const [participantProfiles, setParticipantProfiles] = useState<any[]>([]);
  const [switchModalMatch, setSwitchModalMatch] = useState<{ matchId: string; currentWinnerName: string; newWinnerId: string; newWinnerName: string } | null>(null);
  const [selectedStandingsPlayerId, setSelectedStandingsPlayerId] = useState<string | null>(null);
  const [editOrderOpen, setEditOrderOpen] = useState(false);
  const [editOrderDraft, setEditOrderDraft] = useState<string[]>([]);
  const [editOrderStartIndex, setEditOrderStartIndex] = useState(0);
  const [savingOrder, setSavingOrder] = useState(false);

  useEffect(() => {
    const fetchProfiles = async () => {
      if (!activeTournament?.playerIds) {
        setParticipantProfiles([]);
        return;
      }
      const playerIds = activeTournament.playerIds;
      const promises = playerIds.map(id => getDoc(doc(db, 'users', id)));
      const snaps = await Promise.all(promises);
      const profiles = snaps
        .filter(s => s.exists())
        .map(s => ({ id: s.id, ...s.data() }));
      setParticipantProfiles(profiles);
    };
    fetchProfiles();
  }, [activeTournament]);

  useEffect(() => {
    setSelectedStandingsPlayerId(null);
  }, [activeTournament?.id]);

  // Null-safe values so hooks below can run even while the tournament is still loading.
  // (Returning early before these hooks caused a blank screen after create → refresh worked
  // because activeTournament was already set before TournamentScreen first mounted.)
  const format: TournamentFormat = activeTournament?.format ?? 'league';
  const hideAverages = !!activeTournament?.winnerOnly;
  const tournamentStage: TournamentStage =
    activeTournament?.stage ?? (format === 'cup' ? 'groups' : 'league');
  const allMatches = activeTournament?.matches ?? [];
  const playerIds = activeTournament?.playerIds ?? [];
  const standingOrderOverride = activeTournament?.standingOrderOverride;

  const getPlayerName = (id: string) => {
    return (
      participantProfiles.find(p => p.id === id)?.username ||
      activeTournament?.participants?.find(p => p.id === id)?.name ||
      'Unknown'
    );
  };

  const tournamentMatchSummaries = useMemo(
    () =>
      !activeTournament
        ? []
        : matchHistory.filter(
            (m) =>
              m.tournamentId === activeTournament.id &&
              m.mode !== GameMode.CRICKET
          ),
    [matchHistory, activeTournament]
  );

  // Calculate Standings + per-tournament X01 averages
  const statsUnsorted = playerIds.map(pid => {
    const wins = allMatches.filter(m => m.winnerId === pid).length;
    const matchesPlayed = allMatches.filter(
      m =>
        (m.player1Id === pid || m.player2Id === pid) &&
        m.status === 'finished'
    ).length;

    const summariesForPlayer = tournamentMatchSummaries.filter(s =>
      s.playerIds.includes(pid)
    );

    let sum9 = 0;
    let count9 = 0;
    let sum12 = 0;
    let count12 = 0;

    summariesForPlayer.forEach((summary) => {
      const { avg9, avg12 } = computeX01TurnAveragesForSummary(summary, pid);
      if (avg9 != null) {
        sum9 += avg9;
        count9 += 1;
      }
      if (avg12 != null) {
        sum12 += avg12;
        count12 += 1;
      }
    });

    const tournamentAvg9 = count9 > 0 ? sum9 / count9 : null;
    const tournamentAvg12 = count12 > 0 ? sum12 / count12 : null;

    return {
      playerId: pid,
      name: getPlayerName(pid),
      wins,
      matchesPlayed,
      tournamentAvg9,
      tournamentAvg12,
    };
  });
  const compareLeagueStats = (
    a: (typeof statsUnsorted)[number],
    b: (typeof statsUnsorted)[number]
  ) => compareLeagueStandings(a, b, allMatches);

  const statsSorted = [...statsUnsorted].sort(compareLeagueStats);
  const podiumCircularTies =
    format === 'league'
      ? findPodiumCircularTies(statsSorted, allMatches)
      : [];
  const primaryPodiumTie = podiumCircularTies[0] ?? null;
  const stats = standingOrderOverride?.length
    ? applyStandingOrderOverride(statsSorted, standingOrderOverride)
    : statsSorted;

  const upcomingMatches = allMatches.filter(m => m.status !== 'finished');
  const finishedMatches = allMatches.filter(m => m.status === 'finished');

  const selectedStandingsPlayerName = selectedStandingsPlayerId
    ? getPlayerName(selectedStandingsPlayerId)
    : null;

  const toggleStandingsPlayer = (playerId: string) => {
    setSelectedStandingsPlayerId((prev) => (prev === playerId ? null : playerId));
  };

  const matchIncludesPlayer = (match: { player1Id: string; player2Id: string }) => {
    if (!selectedStandingsPlayerId) return true;
    return (
      match.player1Id === selectedStandingsPlayerId ||
      match.player2Id === selectedStandingsPlayerId
    );
  };

  const filteredUpcomingMatches = upcomingMatches.filter(matchIncludesPlayer);
  const filteredFinishedMatches = finishedMatches.filter(matchIncludesPlayer);

  // Recommend next match to play:
  // - Prefer players who have played fewer games overall
  // - Try to avoid players who just played in the most recent finished match
  const recommendedMatchId = useMemo(() => {
    if (upcomingMatches.length === 0) return null;

    const lastFinished = finishedMatches.length > 0 ? finishedMatches[finishedMatches.length - 1] : null;
    const lastPlayers = lastFinished
      ? new Set<string>([lastFinished.player1Id, lastFinished.player2Id])
      : null;

    // Build a quick lookup for how many games each player has played
    const matchesPlayedMap: Record<string, number> = {};
    stats.forEach((s) => {
      matchesPlayedMap[s.playerId] = s.matchesPlayed;
    });

    let bestMatchId: string | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    upcomingMatches.forEach((match) => {
      const p1Played = matchesPlayedMap[match.player1Id] ?? 0;
      const p2Played = matchesPlayedMap[match.player2Id] ?? 0;

      // Lower total games played is better
      let score = p1Played + p2Played;

      // Strongly discourage back-to-back games for players from the last match
      const involvesLastPlayer =
        lastPlayers &&
        (lastPlayers.has(match.player1Id) || lastPlayers.has(match.player2Id));
      if (involvesLastPlayer) {
        score += 1000;
      }

      if (score < bestScore) {
        bestScore = score;
        bestMatchId = match.id;
      }
    });

    return bestMatchId;
  }, [upcomingMatches, finishedMatches, stats]);

  // 1st place: 2-way tie → head-to-head in ranking; 3+ way → playoff matches or manual order
  const topWins = stats.length > 0 ? stats[0].wins : 0;
  const firstPlaceTiedPlayers =
    upcomingMatches.length === 0 && topWins > 0
      ? stats.filter((s) => s.wins === topWins)
      : [];
  const override = standingOrderOverride ?? [];
  const firstPlaceResolvedByOverride =
    firstPlaceTiedPlayers.length >= 3 &&
    firstPlaceTiedPlayers.every((p) => override.includes(p.playerId));
  const needsFirstPlaceDecision =
    format === 'league' &&
    firstPlaceTiedPlayers.length >= 3 &&
    !firstPlaceResolvedByOverride;
  const tieBreakerPlayers = needsFirstPlaceDecision ? firstPlaceTiedPlayers : [];

  const openEditOrder = (
    playerIdsForOrder: string[],
    startIndex: number,
    referenceOrderIds?: string[]
  ) => {
    const ref = referenceOrderIds ?? stats.map((s) => s.playerId);
    const currentOrder = [...playerIdsForOrder].sort(
      (a, b) => ref.indexOf(a) - ref.indexOf(b)
    );
    setEditOrderDraft(currentOrder);
    setEditOrderStartIndex(startIndex);
    setEditOrderOpen(true);
  };

  // Cup-specific group/knockout views
  const groups = activeTournament?.groups ?? [];
  const advancingPerGroup = activeTournament?.cupConfig?.advancingPerGroup ?? 1;
  const groupMatches = allMatches.filter((m) => (m.stage ?? 'group') === 'group');
  const knockoutAndFinalMatches = allMatches.filter(
    (m) => m.stage === 'knockout' || m.stage === 'final' || m.stage === 'bronze'
  );

  const allGroupMatchesFinished =
    format === 'cup' &&
    groupMatches.length > 0 &&
    groupMatches.every((m) => m.status === 'finished');

  type CupGroupStandingRow = {
    playerId: string;
    name: string;
    wins: number;
    matchesPlayed: number;
    tournamentAvg9: number | null;
    tournamentAvg12: number | null;
  };

  const cupGroupStandings = useMemo(() => {
    if (format !== 'cup') return [];
    const override = standingOrderOverride ?? [];

    return groups.map((group) => {
      const groupFinishedMatches = groupMatches.filter(
        (m) => m.groupId === group.id && m.status === 'finished'
      );

      const sorted: CupGroupStandingRow[] = group.playerIds
        .map((pid) => {
          const wins = groupFinishedMatches.filter((m) => m.winnerId === pid).length;
          const matchesPlayed = groupFinishedMatches.filter(
            (m) =>
              (m.player1Id === pid || m.player2Id === pid) &&
              m.status === 'finished'
          ).length;
          const globalStat = statsUnsorted.find((s) => s.playerId === pid);
          return {
            playerId: pid,
            name: getPlayerName(pid),
            wins,
            matchesPlayed,
            tournamentAvg9: globalStat?.tournamentAvg9 ?? null,
            tournamentAvg12: globalStat?.tournamentAvg12 ?? null,
          };
        })
        .sort((a, b) => compareLeagueStandings(a, b, groupFinishedMatches));

      const standings = override.length
        ? applyStandingOrderOverride(sorted, override)
        : sorted;

      const advancementTies = findAdvancementCircularTies(
        sorted,
        groupFinishedMatches,
        advancingPerGroup
      );
      const unresolvedAdvancementTies = advancementTies.filter(
        (tie) => !tie.playerIds.every((id) => override.includes(id))
      );

      return {
        group,
        standings,
        groupFinishedMatches,
        unresolvedAdvancementTies,
      };
    });
  }, [
    format,
    groups,
    groupMatches,
    statsUnsorted,
    standingOrderOverride,
    advancingPerGroup,
    participantProfiles,
    activeTournament?.participants,
  ]);

  const cupUnresolvedAdvancementTies = useMemo(
    () =>
      cupGroupStandings.flatMap((g) =>
        g.unresolvedAdvancementTies.map((tie) => ({
          groupId: g.group.id,
          groupName: g.group.name,
          standings: g.standings,
          tie,
        }))
      ),
    [cupGroupStandings]
  );

  const hasUnresolvedCupAdvancementTie =
    format === 'cup' && cupUnresolvedAdvancementTies.length > 0;

  const hasKnockoutMatches = knockoutAndFinalMatches.length > 0;
  const upcomingKnockoutMatches = knockoutAndFinalMatches.filter(
    (m) => m.status !== 'finished'
  );

  const knockoutRounds: { round: number; matches: typeof knockoutAndFinalMatches }[] = (() => {
    if (!hasKnockoutMatches) return [];
    const byRound: Record<number, typeof knockoutAndFinalMatches> = {};
    knockoutAndFinalMatches.forEach((m) => {
      const r = m.round ?? 1;
      if (!byRound[r]) byRound[r] = [];
      byRound[r].push(m);
    });
    return Object.entries(byRound)
      .map(([round, matches]) => ({ round: Number(round), matches }))
      .sort((a, b) => a.round - b.round);
  })();

  const cupPodium = useMemo(() => {
    const getName = (id: string) => participantProfiles.find((p) => p.id === id)?.username || 'Unknown';
    if (format !== 'cup' || !hasKnockoutMatches) return null;
    const finalMatch = allMatches.find((m) => m.stage === 'final');
    const bronzeMatch = allMatches.find((m) => m.stage === 'bronze');
    if (!finalMatch || finalMatch.status !== 'finished' || !finalMatch.winnerId) return null;
    const firstId = finalMatch.winnerId;
    const secondId = finalMatch.player1Id === firstId ? finalMatch.player2Id : finalMatch.player1Id;
    const thirdId =
      bronzeMatch && bronzeMatch.status === 'finished' && bronzeMatch.winnerId
        ? bronzeMatch.winnerId
        : null;
    return [
      { place: 1, playerId: firstId, name: getName(firstId) },
      { place: 2, playerId: secondId, name: getName(secondId) },
      ...(thirdId ? [{ place: 3, playerId: thirdId, name: getName(thirdId) }] : []),
    ];
  }, [format, hasKnockoutMatches, allMatches, participantProfiles]);

  const cupComplete = format === 'cup' && hasKnockoutMatches && upcomingMatches.length === 0;

  const cupFinalStandings = useMemo(() => {
    if (!cupComplete || format !== 'cup') return null;
    const finalMatch = allMatches.find((m) => m.stage === 'final');
    const bronzeMatch = allMatches.find((m) => m.stage === 'bronze');
    if (!finalMatch || finalMatch.status !== 'finished' || !finalMatch.winnerId) return null;
    const firstId = finalMatch.winnerId;
    const secondId = finalMatch.player1Id === firstId ? finalMatch.player2Id : finalMatch.player1Id;
    const thirdId =
      bronzeMatch?.status === 'finished' && bronzeMatch.winnerId ? bronzeMatch.winnerId : null;
    const fourthId =
      bronzeMatch?.status === 'finished' && bronzeMatch.winnerId
        ? (bronzeMatch.player1Id === bronzeMatch.winnerId ? bronzeMatch.player2Id : bronzeMatch.player1Id)
        : null;
    const top4Ids = [firstId, secondId, ...(thirdId ? [thirdId] : []), ...(fourthId ? [fourthId] : [])].filter(Boolean);
    const seen = new Set(top4Ids);
    const statById = new Map(statsUnsorted.map((s) => [s.playerId, s]));
    const head = top4Ids
      .map((id) => statById.get(id))
      .filter((s): s is NonNullable<typeof s> => !!s)
      .map((s, idx) => ({ ...s, place: idx + 1 }));
    // Same wins + matchesPlayed → shared place (e.g. 5th & 5th, next is 7th)
    const rest = assignCompetitionPlaces(
      statsUnsorted.filter((s) => !seen.has(s.playerId)).sort(compareRecordOnly),
      head.length + 1
    );
    return [...head, ...rest];
  }, [cupComplete, format, allMatches, statsUnsorted]);

  if (!activeTournament) {
    return (
      <div className="max-w-4xl mx-auto p-10 text-center text-slate-500 dark:text-slate-400">
        Loading tournament…
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto p-4 space-y-6 pb-20">
      <div className="flex items-center justify-between">
        <div>
            <h1 className="text-2xl font-bold text-green-800 dark:text-green-400 font-[Roboto_Slab] flex items-center gap-2">
                <Trophy className="text-yellow-500" /> Tournament
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 uppercase tracking-wider font-bold">
              {activeTournament.mode} Mode · {format === 'cup' ? 'Cup (groups + knockout)' : 'League'}
            </p>
        </div>
        <button onClick={quitTournament} className="text-xs text-red-400 hover:text-red-600 underline">
            Delete Tournament
        </button>
      </div>

      {/* Standings */}
      {format === 'league' ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="bg-slate-50 dark:bg-slate-800 p-2 sm:p-3 border-b border-slate-100 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 text-xs sm:text-sm uppercase sticky top-0 z-20">
              Standings
          </div>
          {/* Avoid inner vertical scrolling; let the page scroll naturally */}
          <div className="sm:overflow-x-auto">
            <table className="w-full min-w-0 sm:min-w-[520px] text-xs sm:text-sm table-fixed sm:table-auto">
                <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 z-10">
                    <tr className="text-slate-400 dark:text-slate-500 border-b border-slate-50 dark:border-slate-800">
                        <th className="px-1.5 py-2 sm:p-3 text-left w-8 sm:w-auto">#<span className="hidden sm:inline">ank</span></th>
                        <th className="px-1.5 py-2 sm:p-3 text-left w-[72px] sm:w-auto">Player</th>
                        <th className="p-2 sm:p-3 text-center w-10 sm:w-auto">P<span className="hidden sm:inline">layed</span></th>
                        <th className="p-2 sm:p-3 text-center text-green-600 w-10 sm:w-auto">W<span className="hidden sm:inline">ins</span></th>
                        {!hideAverages && (
                          <>
                            <th className="hidden sm:table-cell p-2 sm:p-3 text-center w-14 sm:w-auto">9<span className="hidden sm:inline">-dart avg</span></th>
                            <th className="p-2 sm:p-3 text-center w-14 sm:w-auto">12-dart avg.</th>
                          </>
                        )}
                    </tr>
                </thead>
                <tbody>
                    {stats.map((stat, idx) => {
                        const isSelected = selectedStandingsPlayerId === stat.playerId;
                        return (
                        <tr
                          key={stat.playerId}
                          onClick={() => toggleStandingsPlayer(stat.playerId)}
                          className={`border-b border-slate-50 dark:border-slate-800 last:border-0 cursor-pointer ${
                            isSelected ? 'bg-green-50 dark:bg-green-900/20' : ''
                          }`}
                        >
                            <td className="px-1.5 py-2 sm:p-3 font-mono tabular-nums text-slate-400 dark:text-slate-500 w-8 sm:w-auto">#{idx + 1}</td>
                            <td className="px-1.5 py-2 sm:p-3 font-medium text-slate-900 dark:text-slate-100 w-[72px] sm:w-auto">
                              <div className="flex items-center gap-1 min-w-0">
                               {idx === 0 && stat.wins > 0 && <Crown size={12} className="text-yellow-500 sm:hidden" />}
                               {idx === 0 && stat.wins > 0 && <Crown size={14} className="text-yellow-500 hidden sm:block" />}
                               <span className="truncate">{stat.name}</span>
                              </div>
                            </td>
                            <td className="p-2 sm:p-3 text-center font-mono tabular-nums text-slate-500 dark:text-slate-400 w-10 sm:w-auto">{stat.matchesPlayed}</td>
                            <td className="p-2 sm:p-3 text-center font-mono tabular-nums font-bold text-green-700 dark:text-green-400 w-10 sm:w-auto">{stat.wins}</td>
                            {!hideAverages && (
                              <>
                                <td className="hidden sm:table-cell p-2 sm:p-3 text-center font-mono tabular-nums text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 w-14 sm:w-auto">
                                  {stat.tournamentAvg9 != null ? stat.tournamentAvg9.toFixed(1) : '—'}
                                </td>
                                <td className="p-2 sm:p-3 text-center font-mono tabular-nums text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 w-14 sm:w-auto">
                                  {stat.tournamentAvg12 != null ? stat.tournamentAvg12.toFixed(1) : '—'}
                                </td>
                              </>
                            )}
                        </tr>
                        );
                    })}
                </tbody>
            </table>
          </div>
        </div>
      ) : (
        // Cup group stage: standings per group
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
              Group Standings
            </h2>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {cupGroupStandings.map(({ group, standings }) => (
                <div
                  key={group.id}
                  className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden"
                >
                  <div className="bg-slate-50 dark:bg-slate-800 px-3 py-2 border-b border-slate-100 dark:border-slate-700 text-xs font-bold uppercase text-slate-500 dark:text-slate-400">
                    {group.name}
                  </div>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-slate-400 dark:text-slate-500 border-b border-slate-50 dark:border-slate-800">
                        <th className="p-2 text-left">#</th>
                        <th className="p-2 text-left">Player</th>
                        <th className="p-2 text-center">P</th>
                        <th className="p-2 text-center">W</th>
                            {!hideAverages && (
                              <>
                                <th className="p-2 text-center">9-dart</th>
                                <th className="p-2 text-center">12-dart</th>
                              </>
                            )}
                      </tr>
                    </thead>
                    <tbody>
                      {standings.map((s, idx) => {
                        const isSelected = selectedStandingsPlayerId === s.playerId;
                        const advances = idx < advancingPerGroup;
                        return (
                        <tr
                          key={s.playerId}
                          onClick={() => toggleStandingsPlayer(s.playerId)}
                          className={`border-b border-slate-50 dark:border-slate-800 last:border-0 cursor-pointer ${
                            isSelected
                              ? 'bg-green-50 dark:bg-green-900/20'
                              : advances
                                ? 'bg-green-50/40 dark:bg-green-900/10'
                                : ''
                          }`}
                        >
                          <td className="p-2 text-center font-mono text-slate-400 dark:text-slate-500">
                            #{idx + 1}
                          </td>
                          <td className="p-2 text-slate-800 dark:text-slate-100">{s.name}</td>
                          <td className="p-2 text-center text-slate-500 dark:text-slate-400">
                            {s.matchesPlayed}
                          </td>
                          <td className="p-2 text-center font-bold text-green-700 dark:text-green-400">
                            {s.wins}
                          </td>
                              {!hideAverages && (
                                <>
                                  <td className="p-2 text-center font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                    {s.tournamentAvg9 != null ? s.tournamentAvg9.toFixed(1) : '—'}
                                  </td>
                                  <td className="p-2 text-center font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                    {s.tournamentAvg12 != null ? s.tournamentAvg12.toFixed(1) : '—'}
                                  </td>
                                </>
                              )}
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
            ))}
          </div>
        </div>
      )}

      {/* Upcoming Games */}
      <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 text-sm uppercase">
                <Calendar size={16} /> Upcoming Matches
                {selectedStandingsPlayerName ? (
                  <span className="normal-case font-semibold text-green-700 dark:text-green-400">
                    — {selectedStandingsPlayerName}
                  </span>
                ) : null}
            </h3>
            {selectedStandingsPlayerId && (
              <button
                type="button"
                onClick={() => setSelectedStandingsPlayerId(null)}
                className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-green-600 dark:hover:text-green-400 transition-colors"
              >
                Show all
              </button>
            )}
          </div>

          {/* 1st place: 3+ tied — choose playoff matches or manual order */}
          {needsFirstPlaceDecision && (
              <div className="p-8 text-center bg-yellow-50 dark:bg-yellow-900/20 rounded-xl border border-yellow-200 dark:border-yellow-800 text-yellow-800 dark:text-yellow-400">
                  <h3 className="font-bold text-lg mb-1">1st Place Tie</h3>
                  <p className="text-sm mb-4">
                      {tieBreakerPlayers.map(p => p.name).join(', ')} are tied for 1st. Generate playoff matches, or set the order manually.
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
                    <Button
                      onClick={() =>
                        generateTiebreakerMatches(tieBreakerPlayers.map((p) => p.playerId))
                      }
                    >
                      Generate Playoff Matches
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() =>
                        openEditOrder(
                          tieBreakerPlayers.map((p) => p.playerId),
                          0
                        )
                      }
                    >
                      Edit Order
                    </Button>
                  </div>
              </div>
          )}

          {/* Cup: circular H2H affecting advancement — playoff or manual order */}
          {format === 'cup' &&
            tournamentStage === 'groups' &&
            allGroupMatchesFinished &&
            !hasKnockoutMatches &&
            cupUnresolvedAdvancementTies.map(({ groupId, groupName, standings, tie }) => {
              const names = tie.playerIds.map((id) => getPlayerName(id)).join(', ');
              return (
                <div
                  key={`${groupId}-${tie.playerIds.join('-')}`}
                  className="p-8 text-center bg-yellow-50 dark:bg-yellow-900/20 rounded-xl border border-yellow-200 dark:border-yellow-800 text-yellow-800 dark:text-yellow-400"
                >
                  <h3 className="font-bold text-lg mb-1">{groupName}: Advancement Tie</h3>
                  <p className="text-sm mb-4">
                    {names} have a circular head-to-head for a qualifying place. Generate
                    playoff matches, or set the order manually.
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
                    <Button
                      onClick={() =>
                        generateTiebreakerMatches(tie.playerIds, { groupId })
                      }
                    >
                      Generate Playoff Matches
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() =>
                        openEditOrder(
                          tie.playerIds,
                          tie.startIndex,
                          standings.map((s) => s.playerId)
                        )
                      }
                    >
                      Edit Order
                    </Button>
                  </div>
                </div>
              );
            })}

          {/* Cup: prompt to create knockout bracket once groups are done */}
          {format === 'cup' &&
            tournamentStage === 'groups' &&
            allGroupMatchesFinished &&
            !hasKnockoutMatches &&
            !hasUnresolvedCupAdvancementTie && (
            <div className="p-8 text-center bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-100 dark:border-blue-800 text-blue-800 dark:text-blue-300">
              <h3 className="font-bold text-lg mb-1">Groups Complete</h3>
              <p className="text-sm mb-4">
                All group matches are finished. Generate the knockout bracket to continue.
              </p>
              <Button onClick={startCupKnockoutStage}>Generate Knockout Bracket</Button>
            </div>
          )}

          {/* Tournament completion banner (no upcoming matches at all) */}
          {upcomingMatches.length === 0 && format === 'league' && !needsFirstPlaceDecision && (
              <div className="p-8 text-center bg-green-50 dark:bg-green-900/20 rounded-xl border border-green-100 dark:border-green-800 text-green-800 dark:text-green-400">
                  <h3 className="font-bold text-lg mb-1">Tournament Complete!</h3>
                  <p className="text-sm mb-4">The winner is {stats.length > 0 ? stats[0].name : 'N/A'}</p>
                  {primaryPodiumTie && (
                    <p className="text-xs mb-3 text-amber-700 dark:text-amber-400">
                      Circular head-to-head on the podium — set the order before saving.
                    </p>
                  )}
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
                    {primaryPodiumTie && (
                      <Button
                        variant="outline"
                        onClick={() =>
                          openEditOrder(primaryPodiumTie.playerIds, primaryPodiumTie.startIndex)
                        }
                      >
                        Edit Order
                      </Button>
                    )}
                    <Button onClick={finishAndSaveTournament}>Finish & Save Tournament</Button>
                  </div>
              </div>
          )}
          {cupComplete && cupPodium && cupPodium.length >= 2 && (
            <div className="mb-6">
              <h4 className="text-sm font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider mb-4 text-center">
                Podium
              </h4>
              <div className="flex items-end justify-center gap-2 sm:gap-4 max-w-md mx-auto">
                {cupPodium.find((p) => p.place === 2) && (
                  <div className="flex-1 flex flex-col items-center order-1">
                    <div className="w-full bg-slate-200 dark:bg-slate-600 rounded-t-lg py-4 px-2 min-h-[72px] flex flex-col items-center justify-end">
                      <span className="text-2xl mb-1" aria-hidden>🥈</span>
                      <span className="font-bold text-slate-800 dark:text-slate-100 text-sm truncate w-full text-center">
                        {cupPodium.find((p) => p.place === 2)!.name}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase">2nd</span>
                    </div>
                    <div className="w-full h-2 bg-slate-300 dark:bg-slate-500 rounded-b-lg" />
                  </div>
                )}
                {cupPodium.find((p) => p.place === 1) && (
                  <div className="flex-1 flex flex-col items-center order-2">
                    <div className="w-full bg-amber-100 dark:bg-yellow-500/15 rounded-t-lg py-6 px-2 min-h-[88px] flex flex-col items-center justify-end border-2 border-amber-400 dark:border-yellow-500">
                      <span className="text-3xl mb-1" aria-hidden>🥇</span>
                      <span className="font-bold text-slate-800 dark:text-slate-100 text-sm truncate w-full text-center">
                        {cupPodium.find((p) => p.place === 1)!.name}
                      </span>
                      <span className="text-[10px] font-semibold text-amber-700 dark:text-yellow-400 uppercase">1st</span>
                    </div>
                    <div className="w-full h-3 bg-amber-200 dark:bg-yellow-500/25 rounded-b-lg" />
                  </div>
                )}
                {cupPodium.find((p) => p.place === 3) && (
                  <div className="flex-1 flex flex-col items-center order-3">
                    <div className="w-full bg-orange-100 dark:bg-orange-900/30 rounded-t-lg py-3 px-2 min-h-[56px] flex flex-col items-center justify-end">
                      <span className="text-xl mb-1" aria-hidden>🥉</span>
                      <span className="font-bold text-slate-800 dark:text-slate-100 text-sm truncate w-full text-center">
                        {cupPodium.find((p) => p.place === 3)!.name}
                      </span>
                      <span className="text-[10px] font-semibold text-orange-700 dark:text-orange-400 uppercase">3rd</span>
                    </div>
                    <div className="w-full h-1.5 bg-orange-200 dark:bg-orange-800/40 rounded-b-lg" />
                  </div>
                )}
              </div>
            </div>
          )}
          {upcomingMatches.length === 0 && format === 'cup' && hasKnockoutMatches && (
              <div className="p-8 text-center bg-green-50 dark:bg-green-900/20 rounded-xl border border-green-100 dark:border-green-800 text-green-800 dark:text-green-400">
                  <h3 className="font-bold text-lg mb-1">Cup Complete!</h3>
                  <p className="text-sm mb-4">Use \"Finish & Save Tournament\" to store final standings.</p>
                  <Button onClick={finishAndSaveTournament}>Finish & Save Tournament</Button>
              </div>
          )}
          {cupComplete && (cupFinalStandings?.length ?? 0) > 0 && (
            <div className="mt-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
              <div className="bg-slate-50 dark:bg-slate-800 p-3 border-b border-slate-100 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 text-sm uppercase sticky top-0 z-10">
                Final Standings
              </div>
              <div className="overflow-x-auto max-h-80 sm:max-h-none">
                <table className="w-full min-w-[520px] text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 z-10">
                    <tr className="text-slate-400 dark:text-slate-500 border-b border-slate-50 dark:border-slate-800">
                      <th className="p-3 text-left">Rank</th>
                      <th className="p-3 text-left">Player</th>
                      <th className="p-3 text-center">Played</th>
                      <th className="p-3 text-center text-green-600">Wins</th>
                      {!hideAverages && (
                        <>
                          <th className="p-3 text-center">9-dart avg</th>
                          <th className="p-3 text-center">12-dart avg</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {(cupFinalStandings ?? []).map((stat) => (
                      <tr
                        key={stat.playerId}
                        onClick={() => toggleStandingsPlayer(stat.playerId)}
                        className={`border-b border-slate-50 dark:border-slate-800 last:border-0 cursor-pointer ${
                          selectedStandingsPlayerId === stat.playerId
                            ? 'bg-green-50 dark:bg-green-900/20'
                            : ''
                        }`}
                      >
                        <td className="p-3 font-mono text-slate-400 dark:text-slate-500 w-12">
                          #{stat.place}
                        </td>
                        <td className="p-3 font-medium flex items-center gap-2 text-slate-900 dark:text-slate-100">
                          {stat.name}
                        </td>
                        <td className="p-3 text-center text-slate-500 dark:text-slate-400">
                          {stat.matchesPlayed}
                        </td>
                        <td className="p-3 text-center font-bold text-green-700 dark:text-green-400 text-lg">
                          {stat.wins}
                        </td>
                        {!hideAverages && (
                          <>
                            <td className="p-3 text-center font-mono text-xs text-slate-600 dark:text-slate-300">
                              {stat.tournamentAvg9 != null ? stat.tournamentAvg9.toFixed(1) : '—'}
                            </td>
                            <td className="p-3 text-center font-mono text-xs text-slate-600 dark:text-slate-300">
                              {stat.tournamentAvg12 != null ? stat.tournamentAvg12.toFixed(1) : '—'}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Cup knockout bracket graph */}
          {format === 'cup' && hasKnockoutMatches && upcomingKnockoutMatches.length > 0 && (
            <div className="space-y-3 mb-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Knockout Bracket
              </h4>
              <div className="overflow-x-auto">
                <div className="flex gap-6 min-w-[320px]">
                  {knockoutRounds.map(({ round, matches }) => {
                    const visibleMatches = matches.filter(matchIncludesPlayer);
                    if (selectedStandingsPlayerId && visibleMatches.length === 0) return null;

                    const hasFinal = matches.some((m) => m.stage === 'final');
                    const hasBronze = matches.some((m) => m.stage === 'bronze');
                    const mainMatches = visibleMatches.filter((m) => m.stage !== 'bronze');
                    const bronzeMatches = visibleMatches.filter((m) => m.stage === 'bronze');

                    const roundTitle = hasFinal
                      ? 'Final'
                      : hasBronze && mainMatches.length === 0
                        ? '3rd Place'
                        : round === 1 && matches.length > 2
                          ? 'Quarter-finals'
                          : round === 1 && matches.length === 2
                            ? 'Semi-finals'
                            : `Round ${round}`;

                    const renderMatchCard = (
                      m: (typeof visibleMatches)[number],
                      variant: 'default' | 'final' | 'bronze'
                    ) => {
                      const p1 = getPlayerName(m.player1Id);
                      const p2 = getPlayerName(m.player2Id);
                      const isUpcoming = m.status !== 'finished';
                      const isBronze = variant === 'bronze';
                      const isFinal = variant === 'final';

                      const borderClass = !isUpcoming
                        ? 'border-slate-200 dark:border-slate-700 opacity-70'
                        : isBronze
                          ? 'border-amber-400 dark:border-amber-600 ring-1 ring-amber-300/40 dark:ring-amber-700/40'
                          : isFinal
                            ? 'border-yellow-400 dark:border-yellow-600 ring-1 ring-yellow-300/40 dark:ring-yellow-700/40'
                            : 'border-green-300 dark:border-green-700';

                      const badgeClass = isBronze
                        ? 'bg-amber-700 text-amber-50'
                        : isFinal
                          ? 'bg-yellow-600 text-yellow-50'
                          : 'bg-slate-800 text-slate-100';

                      const stageLabel = isFinal
                        ? 'Final'
                        : isBronze
                          ? 'Bronze · 3rd place'
                          : undefined;

                      return (
                        <div
                          key={m.id}
                          className={`relative px-3 py-2 rounded-lg border text-xs bg-slate-50 dark:bg-slate-900 ${borderClass} ${
                            isBronze ? 'bg-amber-50/70 dark:bg-amber-950/30' : ''
                          }`}
                        >
                          {stageLabel && (
                            <div
                              className={`absolute -top-2 left-2 px-1.5 py-0.5 rounded-full text-[9px] font-semibold shadow-sm ${badgeClass}`}
                            >
                              {stageLabel}
                            </div>
                          )}
                          <div className="flex justify-between items-center mt-1">
                            <span
                              className={
                                m.winnerId === m.player1Id
                                  ? 'font-semibold text-green-700 dark:text-green-400'
                                  : 'text-slate-700 dark:text-slate-200'
                              }
                            >
                              {p1}
                            </span>
                            <span className="mx-1 text-[10px] text-slate-400 dark:text-slate-500">
                              vs
                            </span>
                            <span
                              className={
                                m.winnerId === m.player2Id
                                  ? 'font-semibold text-green-700 dark:text-green-400'
                                  : 'text-slate-700 dark:text-slate-200'
                              }
                            >
                              {p2}
                            </span>
                          </div>
                          {isUpcoming && (
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span
                                className={`text-[10px] ${
                                  isBronze
                                    ? 'text-amber-700 dark:text-amber-400 font-medium'
                                    : 'text-slate-400 dark:text-slate-500'
                                }`}
                              >
                                {isBronze ? '3rd place match' : 'Upcoming'}
                              </span>
                              <Button size="sm" onClick={() => startTournamentMatch(m.id)}>
                                Play <Play size={12} className="ml-1" />
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    };

                    return (
                    <div key={round} className="flex-1 space-y-3">
                      <div className="text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                        {roundTitle}
                      </div>
                      <div className="space-y-3">
                        {mainMatches.map((m) =>
                          renderMatchCard(
                            m,
                            m.stage === 'final' ? 'final' : 'default'
                          )
                        )}
                      </div>
                      {bronzeMatches.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <div className="text-center text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                            3rd Place · Bronze
                          </div>
                          <div className="space-y-3">
                            {bronzeMatches.map((m) => renderMatchCard(m, 'bronze'))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                  })}
                </div>
              </div>
            </div>
          )}

          {(format === 'league' || (format === 'cup' && tournamentStage === 'groups')) && (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredUpcomingMatches.map(match => {
                  const p1Name = getPlayerName(match.player1Id);
                  const p2Name = getPlayerName(match.player2Id);
                  const isRecommended = match.id === recommendedMatchId;
                  return (
                      <div
                        key={match.id}
                        className={`bg-white dark:bg-slate-900 p-4 rounded-lg border shadow-sm flex justify-between items-center ${
                          isRecommended
                            ? 'border-green-500 ring-2 ring-green-300'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-3 text-slate-800 dark:text-slate-200 font-medium">
                                <span>{p1Name}</span>
                                <span className="text-slate-300 dark:text-slate-600 text-xs font-bold">VS</span>
                                <span>{p2Name}</span>
                            </div>
                            {isRecommended && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-green-50 text-green-700 border border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-700">
                                Recommended next
                              </span>
                            )}
                          </div>
                          <Button size="sm" onClick={() => startTournamentMatch(match.id)}>
                              Play <Play size={14} className="ml-1" />
                          </Button>
                      </div>
                  );
              })}
              {selectedStandingsPlayerId &&
                filteredUpcomingMatches.length === 0 &&
                upcomingMatches.length > 0 && (
                <p className="col-span-full text-sm text-slate-400 dark:text-slate-500 text-center py-4">
                  No upcoming matches for “{selectedStandingsPlayerName}”
                </p>
              )}
            </div>
          )}
      </div>

      {/* Finished Games */}
      {filteredFinishedMatches.length > 0 && (
        <div className="space-y-2 pt-4">
             <h3 className="font-bold text-slate-400 dark:text-slate-500 text-xs uppercase">
               Completed
               {selectedStandingsPlayerName ? (
                 <span className="normal-case font-semibold text-green-700 dark:text-green-400 ml-1">
                   — {selectedStandingsPlayerName}
                 </span>
               ) : null}
             </h3>
             <div className="opacity-70">
                {filteredFinishedMatches.map(match => {
                    const p1Name = getPlayerName(match.player1Id);
                    const p2Name = getPlayerName(match.player2Id);
                    const winnerName = getPlayerName(match.winnerId || '');
                    const otherPlayerId = match.winnerId === match.player1Id ? match.player2Id : match.player1Id;
                    const otherPlayerName = match.winnerId === match.player1Id ? p2Name : p1Name;
                    return (
                        <div key={match.id} className="bg-slate-50 dark:bg-slate-800 p-3 rounded border border-slate-100 dark:border-slate-700 flex justify-between items-center mb-2 text-sm">
                            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                                <span className={match.winnerId === match.player1Id ? 'font-bold text-green-700 dark:text-green-400' : ''}>{p1Name}</span>
                                <span className="text-slate-300 dark:text-slate-600 text-xs">vs</span>
                                <span className={match.winnerId === match.player2Id ? 'font-bold text-green-700 dark:text-green-400' : ''}>{p2Name}</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <div className="flex items-center gap-1 text-green-600 dark:text-green-400 text-xs font-bold">
                                    Winner: {winnerName} <CheckCircle2 size={12} />
                                </div>
                                {hideAverages && (
                                    <button
                                        onClick={() => setSwitchModalMatch({
                                            matchId: match.id,
                                            currentWinnerName: winnerName,
                                            newWinnerId: otherPlayerId,
                                            newWinnerName: otherPlayerName,
                                        })}
                                        className="p-1.5 rounded-md bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-300 transition-colors"
                                        title="Switch winner"
                                    >
                                        <ArrowLeftRight size={14} />
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
             </div>
        </div>
      )}

      {/* Switch Winner Confirmation Modal */}
      {switchModalMatch && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl max-w-sm w-full p-6">
            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-3">
              Switch Winner?
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-6">
              Change the winner from <span className="font-semibold text-slate-800 dark:text-slate-100">{switchModalMatch.currentWinnerName}</span> to <span className="font-semibold text-green-600 dark:text-green-400">{switchModalMatch.newWinnerName}</span>?
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setSwitchModalMatch(null)}
                className="flex-1 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors font-medium"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  switchTournamentMatchWinner(switchModalMatch.matchId, switchModalMatch.newWinnerId);
                  setSwitchModalMatch(null);
                }}
                className="flex-1 px-4 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white transition-colors font-medium"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Order Modal — 1st-place multi-tie or circular podium H2H */}
      {editOrderOpen && editOrderDraft.length >= 2 && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl max-w-sm w-full p-6">
            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1">
              Edit Order
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-4">
              Drag to set the ranking for the tied players.
            </p>
            <DragDropContext
              onDragEnd={(result: DropResult) => {
                if (!result.destination) return;
                const from = result.source.index;
                const to = result.destination.index;
                if (from === to) return;
                setEditOrderDraft((prev) => {
                  const next = [...prev];
                  const [moved] = next.splice(from, 1);
                  next.splice(to, 0, moved);
                  return next;
                });
              }}
            >
              <Droppable droppableId="standing-order">
                {(provided) => (
                  <ul
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    className="space-y-2 mb-6"
                  >
                    {editOrderDraft.map((playerId, idx) => {
                      const place = editOrderStartIndex + idx + 1;
                      return (
                        <Draggable key={playerId} draggableId={playerId} index={idx}>
                          {(dragProvided, snapshot) => (
                            <li
                              ref={dragProvided.innerRef}
                              {...dragProvided.draggableProps}
                              className={`flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900/60 px-3 py-2 transition-shadow ${
                                snapshot.isDragging ? 'shadow-lg ring-2 ring-green-500/30' : ''
                              }`}
                            >
                              <div
                                {...dragProvided.dragHandleProps}
                                className="cursor-grab active:cursor-grabbing text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400"
                                aria-label="Drag to reorder"
                              >
                                <GripVertical size={18} />
                              </div>
                              <span className="font-mono text-xs text-slate-400 w-6">#{place}</span>
                              <span className="flex-1 font-medium text-slate-800 dark:text-slate-100 truncate">
                                {getPlayerName(playerId)}
                              </span>
                            </li>
                          )}
                        </Draggable>
                      );
                    })}
                    {provided.placeholder}
                  </ul>
                )}
              </Droppable>
            </DragDropContext>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setEditOrderOpen(false);
                  setEditOrderDraft([]);
                }}
                className="flex-1 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingOrder || editOrderDraft.length < 2}
                onClick={async () => {
                  setSavingOrder(true);
                  try {
                    await saveStandingOrderOverride(editOrderDraft);
                    setEditOrderOpen(false);
                    setEditOrderDraft([]);
                  } finally {
                    setSavingOrder(false);
                  }
                }}
                className="flex-1 px-4 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white transition-colors font-medium disabled:opacity-50"
              >
                {savingOrder ? 'Saving…' : 'Save Order'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
