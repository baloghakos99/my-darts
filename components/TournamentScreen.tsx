
import React, { useState, useEffect, useMemo } from 'react';
import { useGame } from '../context/GameContext';
import { GameMode, MatchSummary, Turn } from '../types';
import { Button } from './Button';
import { Trophy, Play, CheckCircle2, Calendar, Trash2, Crown } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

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
  const { activeTournament, startTournamentMatch, finishAndSaveTournament, generateTiebreakerMatches, quitTournament, matchHistory } = useGame();
  const [participantProfiles, setParticipantProfiles] = useState<any[]>([]);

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

  if (!activeTournament) return null;

  const getPlayerName = (id: string) => {
    return participantProfiles.find(p => p.id === id)?.username || 'Unknown';
  };

  const tournamentMatchSummaries = useMemo(
    () =>
      matchHistory.filter(
        (m) =>
          m.tournamentId === activeTournament.id &&
          m.mode !== GameMode.CRICKET
      ),
    [matchHistory, activeTournament.id]
  );

  // Calculate Standings + per-tournament X01 averages
  const stats = activeTournament.playerIds
    .map(pid => {
      const wins = activeTournament.matches.filter(m => m.winnerId === pid).length;
      const matchesPlayed = activeTournament.matches.filter(
        m =>
          (m.player1Id === pid || m.player2Id === pid) &&
          m.status === 'finished'
      ).length;

      // Per-tournament averages from completed X01 matches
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
    })
    .sort((a, b) => {
      // 1) More points (wins) first
      if (b.wins !== a.wins) return b.wins - a.wins;

      // 2) If tied on points, fewer games played takes the lead
      if (a.matchesPlayed !== b.matchesPlayed) {
        return a.matchesPlayed - b.matchesPlayed;
      }

      // 3) If still tied, use head‑to‑head result
      const headToHeadMatches = activeTournament.matches.filter(
        m =>
          m.status === 'finished' &&
          ((m.player1Id === a.playerId && m.player2Id === b.playerId) ||
            (m.player1Id === b.playerId && m.player2Id === a.playerId))
      );

      const aHeadWins = headToHeadMatches.filter(
        m => m.winnerId === a.playerId
      ).length;
      const bHeadWins = headToHeadMatches.filter(
        m => m.winnerId === b.playerId
      ).length;

      if (aHeadWins !== bHeadWins) {
        // player with more head‑to‑head wins goes ahead
        return bHeadWins - aHeadWins;
      }

      // Otherwise leave them in existing order
      return 0;
    });

  const upcomingMatches = activeTournament.matches.filter(m => m.status !== 'finished');
  const finishedMatches = activeTournament.matches.filter(m => m.status === 'finished');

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

  // Check for a tie-breaker scenario
  const isTieBreakerNeeded = () => {
    if (upcomingMatches.length > 0 || stats.length < 2) return false;
    
    const topScore = stats[0].wins;
    if (topScore === 0) return false; // No tie-breaker if everyone has 0 wins

    const playersWithTopScore = stats.filter(s => s.wins === topScore);
    return playersWithTopScore.length > 1;
  };

  const tieBreakerPlayers = isTieBreakerNeeded() ? stats.filter(s => s.wins === stats[0].wins) : [];

  return (
    <div className="max-w-4xl mx-auto p-4 space-y-6 pb-20">
      <div className="flex items-center justify-between">
        <div>
            <h1 className="text-2xl font-bold text-green-800 dark:text-green-400 font-[Roboto_Slab] flex items-center gap-2">
                <Trophy className="text-yellow-500" /> Tournament
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 uppercase tracking-wider font-bold">{activeTournament.mode} Mode</p>
        </div>
        <button onClick={quitTournament} className="text-xs text-red-400 hover:text-red-600 underline">
            Abandon Tournament
        </button>
      </div>

      {/* Standings Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="bg-slate-50 dark:bg-slate-800 p-3 border-b border-slate-100 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 text-sm uppercase sticky top-0 z-20">
            Standings
        </div>
        <div className="overflow-x-auto max-h-80 sm:max-h-none">
          <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 z-10">
                  <tr className="text-slate-400 dark:text-slate-500 border-b border-slate-50 dark:border-slate-800">
                      <th className="p-3 text-left">Rank</th>
                      <th className="p-3 text-left">Player</th>
                      <th className="p-3 text-center">Played</th>
                      <th className="p-3 text-center text-green-600">Wins</th>
                      <th className="p-3 text-center">9-dart avg</th>
                      <th className="p-3 text-center">12-dart avg</th>
                  </tr>
              </thead>
              <tbody>
                  {stats.map((stat, idx) => (
                      <tr key={stat.playerId} className="border-b border-slate-50 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="p-3 font-mono text-slate-400 dark:text-slate-500 w-12">#{idx + 1}</td>
                          <td className="p-3 font-medium flex items-center gap-2 text-slate-900 dark:text-slate-100">
                             {idx === 0 && stat.wins > 0 && <Crown size={14} className="text-yellow-500" />} 
                             {stat.name} 
                          </td>
                          <td className="p-3 text-center text-slate-500 dark:text-slate-400">{stat.matchesPlayed}</td>
                          <td className="p-3 text-center font-bold text-green-700 dark:text-green-400 text-lg">{stat.wins}</td>
                          <td className="p-3 text-center font-mono text-xs text-slate-600 dark:text-slate-300">
                            {stat.tournamentAvg9 != null ? stat.tournamentAvg9.toFixed(1) : '—'}
                          </td>
                          <td className="p-3 text-center font-mono text-xs text-slate-600 dark:text-slate-300">
                            {stat.tournamentAvg12 != null ? stat.tournamentAvg12.toFixed(1) : '—'}
                          </td>
                      </tr>
                  ))}
              </tbody>
          </table>
        </div>
      </div>

      {/* Upcoming Games */}
      <div className="space-y-2">
          <h3 className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 text-sm uppercase">
              <Calendar size={16} /> Upcoming Matches
          </h3>
          {upcomingMatches.length === 0 && isTieBreakerNeeded() && (
              <div className="p-8 text-center bg-yellow-50 dark:bg-yellow-900/20 rounded-xl border border-yellow-200 dark:border-yellow-800 text-yellow-800 dark:text-yellow-400">
                  <h3 className="font-bold text-lg mb-1">Tie-Breaker!</h3>
                  <p className="text-sm mb-4">
                      {tieBreakerPlayers.map(p => p.name).join(', ')} are tied. A playoff round will be generated.
                  </p>
                  <Button onClick={() => generateTiebreakerMatches(tieBreakerPlayers.map(p => p.playerId))}>
                    Generate Playoff Matches
                  </Button>
              </div>
          )}
          {upcomingMatches.length === 0 && !isTieBreakerNeeded() && (
              <div className="p-8 text-center bg-green-50 dark:bg-green-900/20 rounded-xl border border-green-100 dark:border-green-800 text-green-800 dark:text-green-400">
                  <h3 className="font-bold text-lg mb-1">Tournament Complete!</h3>
                  <p className="text-sm mb-4">The winner is {stats.length > 0 ? stats[0].name : 'N/A'}</p>
                  <Button onClick={finishAndSaveTournament}>Finish & Save Tournament</Button>
              </div>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {upcomingMatches.map(match => {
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
          </div>
      </div>

      {/* Finished Games */}
      {finishedMatches.length > 0 && (
        <div className="space-y-2 pt-4">
             <h3 className="font-bold text-slate-400 dark:text-slate-500 text-xs uppercase">Completed</h3>
             <div className="opacity-70">
                {finishedMatches.map(match => {
                    const p1Name = getPlayerName(match.player1Id);
                    const p2Name = getPlayerName(match.player2Id);
                    const winnerName = getPlayerName(match.winnerId || '');
                    return (
                        <div key={match.id} className="bg-slate-50 dark:bg-slate-800 p-3 rounded border border-slate-100 dark:border-slate-700 flex justify-between items-center mb-2 text-sm">
                            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                                <span className={match.winnerId === match.player1Id ? 'font-bold text-green-700 dark:text-green-400' : ''}>{p1Name}</span>
                                <span className="text-slate-300 dark:text-slate-600 text-xs">vs</span>
                                <span className={match.winnerId === match.player2Id ? 'font-bold text-green-700 dark:text-green-400' : ''}>{p2Name}</span>
                            </div>
                            <div className="flex items-center gap-1 text-green-600 dark:text-green-400 text-xs font-bold">
                                Winner: {winnerName} <CheckCircle2 size={12} />
                            </div>
                        </div>
                    );
                })}
             </div>
        </div>
      )}

    </div>
  );
};
