
import React, { useState, useEffect, useMemo } from 'react';
import { useGame } from '../context/GameContext'; // Note: addPlayer/deletePlayer are no longer used here
import { useAuth } from '../context/AuthContext';
import { GameMode, CheckoutMode, CricketMode, TournamentFormat, BOT_AVG_BANDS, isBotPlayerId } from '../types';
import { createBotPlayer } from '../utils/botPlay';
import {
  CUP_SEEDING_RECENT_MATCHES,
  getRecentWinStats,
  groupLetterForSeedIndex,
  rankPlayersByRecentWinRate,
} from '../utils/playerRanking';
import { Button } from './Button';
import { Users, Trophy, Plus, Trash2, Medal, Target, Zap, Scale, UserPlus, X, GripVertical, Crown, Bot } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';

export const SetupScreen: React.FC = () => {
  const { userProfile } = useAuth();
  const {
    startMatch, createTournament, matchHistory, exportData,
    activeSession,
    setupPlayers: matchPlayers, setSetupPlayers: setMatchPlayers,
    setupMode: mode, setSetupMode: setMode,
    setupCheckoutMode: checkoutMode, setSetupCheckoutMode: setCheckoutMode,
    setupCricketMode: cricketMode, setSetupCricketMode: setCricketMode,
    setupIsTournament: isTournament, setSetupIsTournament: setIsTournament,
    setupWinnerOnly: winnerOnly, setSetupWinnerOnly: setWinnerOnly,
    setupTournamentFormat: tournamentFormat, setSetupTournamentFormat: setTournamentFormat,
    setupCupGroupCount, setSetupCupGroupCount,
    setupCupPlayersPerGroup, setSetupCupPlayersPerGroup,
    setupCupAdvancingPerGroup, setSetupCupAdvancingPerGroup,
  } = useGame();

  const hasActiveSession = activeSession?.status === 'active';
  
  const [isFriendsModalOpen, setIsFriendsModalOpen] = useState(false);
  const [friendProfiles, setFriendProfiles] = useState<any[]>([]);
  const [guestName, setGuestName] = useState('');
  const [vsBot, setVsBot] = useState(false);
  const [botAvgBandIndex, setBotAvgBandIndex] = useState(2); // default 40–45
  /** Cup seeding order (player ids). Auto-ranked by form; user can drag to override. */
  const [cupSeedOrder, setCupSeedOrder] = useState<string[]>([]);
  const [cupSeedManual, setCupSeedManual] = useState(false);

  useEffect(() => {
    const fetchFriendProfiles = async () => {
      if (!userProfile?.friends) {
        setFriendProfiles([]);
        return;
      }

      const activeFriends = userProfile.friends.filter((f: any) => f.status === 'active');
      const uids = activeFriends.map((f: any) => f.userId);
      const promises = uids.map((uid: string) => getDoc(doc(db, 'users', uid)).then(s => s.exists() ? { id: s.id, ...s.data() } : null));
      const res = await Promise.all(promises);
      setFriendProfiles(res.filter(Boolean) as any[]);
    };

    fetchFriendProfiles();
  }, [userProfile]);

  // Automatically add the logged-in user to the match when their profile loads
  useEffect(() => {
    if (userProfile && matchPlayers.length === 0) {
      setMatchPlayers([userProfile]);
    }
  }, [userProfile]);

  // Effect to remove guest players if user switches to tournament mode
  useEffect(() => {
    if (isTournament) {
      setMatchPlayers(currentPlayers => currentPlayers.filter(p => !p.isGuest));
    }
  }, [isTournament]);

  // Session and tournament cannot run together
  useEffect(() => {
    if (hasActiveSession && isTournament) {
      setIsTournament(false);
    }
  }, [hasActiveSession, isTournament, setIsTournament]);

  // Keep Vs Bot lobby as user + bot only; force X01 when enabled
  useEffect(() => {
    if (!vsBot || !userProfile) return;
    const band = BOT_AVG_BANDS[botAvgBandIndex] ?? BOT_AVG_BANDS[2];
    const bot = createBotPlayer(band.min, band.max);
    setMatchPlayers([userProfile, bot]);
    if (mode === GameMode.CRICKET) {
      setMode(GameMode.X01_501);
    }
    if (isTournament) setIsTournament(false);
    if (winnerOnly) setWinnerOnly(false);
  }, [vsBot, botAvgBandIndex, userProfile]);

  const matchesPlayed = useMemo(() => {
    if (!userProfile?.id) return 0;
    return matchHistory.filter(
      (m) => !m.isBotMatch && m.playerIds?.includes(userProfile.id)
    ).length;
  }, [matchHistory, userProfile?.id]);

  const toggleVsBot = (enabled: boolean) => {
    setVsBot(enabled);
    if (!enabled && userProfile) {
      setMatchPlayers([userProfile]);
    }
  };

  // Keep basic defaults for cup config in sync with player count.
  const totalPlayers = matchPlayers.length;

  useEffect(() => {
    if (!isTournament || tournamentFormat !== 'cup') return;
    // Ensure group count and players per group are within reasonable bounds.
    if (setupCupGroupCount > totalPlayers && totalPlayers > 0) {
      setSetupCupGroupCount(totalPlayers);
    }
    if (setupCupGroupCount < 1) {
      setSetupCupGroupCount(1);
    }
    if (setupCupPlayersPerGroup < 2 && totalPlayers >= 2) {
      setSetupCupPlayersPerGroup(2);
    }
  }, [
    isTournament,
    tournamentFormat,
    totalPlayers,
    setupCupGroupCount,
    setupCupPlayersPerGroup,
    setSetupCupGroupCount,
    setSetupCupPlayersPerGroup,
  ]);

  // Derived list of friends who are not already in the match
  const availableFriends = friendProfiles.filter(f => !matchPlayers.some(mp => mp.id === f.id));

  const addGuestPlayer = () => {
    if (guestName.trim() === '') return;
    const newGuest = {
      id: `guest_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      username: guestName.trim(),
      isGuest: true,
    };
    setMatchPlayers([...matchPlayers, newGuest]);
    setGuestName('');
  };

  const addFriendToMatch = (friend: any) => {
    setMatchPlayers([...matchPlayers, friend]);
  };

  const removePlayerFromMatch = (playerId: string) => {
    setMatchPlayers(matchPlayers.filter(p => p.id !== playerId));
  };

  const addCurrentUserToMatch = () => {
    if (userProfile && !matchPlayers.some(p => p.id === userProfile.id)) {
      setMatchPlayers([...matchPlayers, userProfile]);
    }
  };

  const totalAdvancingFromGroups =
    isTournament && tournamentFormat === 'cup'
      ? setupCupGroupCount * setupCupAdvancingPerGroup
      : 0;

  const isCupConfigValid =
    !isTournament ||
    tournamentFormat !== 'cup' ||
    (setupCupGroupCount >= 1 &&
      setupCupAdvancingPerGroup >= 1 &&
      totalAdvancingFromGroups > 0 &&
      (totalAdvancingFromGroups & (totalAdvancingFromGroups - 1)) === 0);

  const showCupSeeding =
    isTournament &&
    tournamentFormat === 'cup' &&
    isCupConfigValid &&
    matchPlayers.length >= 2;

  // Keep cup seed order in sync with roster.
  // Until the user drags, re-auto-rank when players/history change.
  // After a manual reorder, keep that order and only append newcomers.
  useEffect(() => {
    if (!isTournament || tournamentFormat !== 'cup') {
      setCupSeedOrder([]);
      setCupSeedManual(false);
      return;
    }

    setCupSeedOrder((prev) => {
      const rankedIds = rankPlayersByRecentWinRate(matchPlayers, matchHistory).map(
          (entry) => entry.player.id
        );
      const idSet = new Set(matchPlayers.map((p) => p.id));
      const kept = prev.filter((id) => idSet.has(id));
      const keptSet = new Set(kept);

      if (!cupSeedManual || kept.length === 0) {
        return rankedIds;
      }

      const newcomers = rankedIds.filter((id) => !keptSet.has(id));
      return [...kept, ...newcomers];
    });
  }, [isTournament, tournamentFormat, matchPlayers, matchHistory, cupSeedManual]);

  const cupSeeding = useMemo(() => {
    if (!showCupSeeding) return [];
    const byId = new Map(matchPlayers.map((p) => [p.id, p]));
    return cupSeedOrder
      .map((id, index) => {
        const player = byId.get(id);
        if (!player) return null;
        return {
          player,
          seed: index + 1,
          stats: getRecentWinStats(id, matchHistory),
        };
      })
      .filter(
        (entry): entry is { player: any; seed: number; stats: ReturnType<typeof getRecentWinStats> } =>
          entry != null
      );
  }, [showCupSeeding, cupSeedOrder, matchPlayers, matchHistory]);

  const handleStart = () => {
    if (isTournament && hasActiveSession) {
      window.alert('You are in an active session. Finish it in Statistics → Sessions before starting a tournament.');
      return;
    }
    if (isTournament) {
      if (tournamentFormat === 'cup' && !isCupConfigValid) {
        window.alert(
          'Invalid cup configuration. Total advancing players (groups × advancing per group) must be a power of two.'
        );
        return;
      }
      // For tournaments, we pass the full player objects and cup configuration (if needed)
      const cupConfig =
        tournamentFormat === 'cup'
          ? {
              groupCount: setupCupGroupCount,
              playersPerGroup: setupCupPlayersPerGroup,
              advancingPerGroup: setupCupAdvancingPerGroup,
            }
          : undefined;
      const playersForTournament =
        tournamentFormat === 'cup'
          ? cupSeedOrder
              .map((id) => matchPlayers.find((p) => p.id === id))
              .filter(Boolean)
          : matchPlayers;
      createTournament(
        playersForTournament,
        mode,
        checkoutMode,
        cricketMode,
        tournamentFormat as TournamentFormat,
        cupConfig,
        winnerOnly
      );
    } else if (vsBot) {
      const band = BOT_AVG_BANDS[botAvgBandIndex] ?? BOT_AVG_BANDS[2];
      startMatch(matchPlayers, mode, checkoutMode, cricketMode, false, {
        isBotMatch: true,
        botAvgMin: band.min,
        botAvgMax: band.max,
      });
    } else {
      startMatch(matchPlayers, mode, checkoutMode, cricketMode, winnerOnly);
    }
  };

  const onDragEnd = (result: DropResult) => {
    // dropped outside the list
    if (!result.destination) {
      return;
    }

    const items = Array.from(matchPlayers);
    const [reorderedItem] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reorderedItem);

    setMatchPlayers(items);
  };

  const onCupSeedDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    if (result.source.index === result.destination.index) return;

    setCupSeedManual(true);
    setCupSeedOrder((prev) => {
      const items = Array.from(prev);
      const [moved] = items.splice(result.source.index, 1);
      items.splice(result.destination!.index, 0, moved);
      return items;
    });
  };
  const handleExport = () => {
      const data = exportData();
      navigator.clipboard.writeText(data).then(() => {
          alert("Data copied to clipboard! Send this to your friend.");
      });
  };

  const canStart = isTournament
    ? matchPlayers.length >= 2 && (tournamentFormat !== 'cup' || isCupConfigValid)
    : vsBot
      ? matchPlayers.length === 2 && (mode === GameMode.X01_301 || mode === GameMode.X01_501)
      : matchPlayers.length > 0;
  const showCheckoutOptions = mode === GameMode.X01_301 || mode === GameMode.X01_501;
  const showCricketOptions = mode === GameMode.CRICKET && !vsBot;

  return (
    <div className="max-w-md mx-auto p-6 space-y-6 pb-20">
      <div className="text-center space-y-2 relative">
        <h1 className="text-4xl font-bold text-green-800 dark:text-green-400 font-[Roboto_Slab]">DartCounter Pro</h1>
        <p className="text-slate-500 dark:text-slate-400">Setup {isTournament ? 'Tournament' : 'Match'}</p>
      </div>

      {hasActiveSession && (
        <div className="rounded-xl border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 px-4 py-3 text-sm text-green-900 dark:text-green-200">
          <p className="font-semibold">Session active</p>
          <p className="mt-0.5 text-green-800/80 dark:text-green-300/80">
            {(activeSession?.playerNames ?? []).join(', ')}
          </p>
          <p className="mt-1 text-xs text-green-700/70 dark:text-green-400/70">
            Matches among these players are tagged to the session. Winner-only, bot, guest, and tournament matches are not.
          </p>
        </div>
      )}

      {/* Type Toggle */}
      <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
          <button 
            className={`flex-1 py-2 text-sm font-bold rounded-md transition-all leading-tight ${!isTournament ? 'bg-white dark:bg-slate-700 shadow text-green-700 dark:text-green-400' : 'text-slate-500 dark:text-slate-400'}`}
            onClick={() => setIsTournament(false)}
            disabled={vsBot}
          >
              Quick Match
          </button>
          <button 
            className={`flex-1 py-2 text-sm font-bold rounded-md transition-all flex items-center justify-center gap-2 leading-tight ${isTournament ? 'bg-white dark:bg-slate-700 shadow text-green-700 dark:text-green-400' : 'text-slate-500 dark:text-slate-400'} ${vsBot || hasActiveSession ? 'opacity-40 cursor-not-allowed' : ''}`}
            onClick={() => {
              if (vsBot || hasActiveSession) return;
              setIsTournament(true);
            }}
            disabled={vsBot || hasActiveSession}
            title={hasActiveSession ? 'Finish the active session first' : undefined}
          >
              <Medal size={14} /> Tournament
          </button>
      </div>

      {/* Vs Bot practice */}
      <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-700">
        <div className="flex items-center justify-between gap-3">
          <div>
            <label className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
              <Bot size={16} />
              Vs Bot (X01 practice)
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              1v1 vs CPU. Saved separately — does not count toward your stats.
            </p>
          </div>
          <button
            onClick={() => toggleVsBot(!vsBot)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 ${
              vsBot ? 'bg-green-600' : 'bg-slate-200 dark:bg-slate-700'
            }`}
            role="switch"
            aria-checked={vsBot}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition-transform ${
                vsBot ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
        {vsBot && (
          <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Bot average band
            </label>
            <select
              value={botAvgBandIndex}
              onChange={(e) => setBotAvgBandIndex(Number(e.target.value))}
              className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
            >
              {BOT_AVG_BANDS.map((band, i) => (
                <option key={band.label} value={i}>
                  {band.name} (avg:{band.label}, CO:{Math.round(band.checkoutMin * 100)}–{Math.round(band.checkoutMax * 100)}%)
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Winner-only (pub counter) Toggle */}
      {!vsBot && (
      <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-700">
        <div className="flex items-center justify-between gap-3">
          <div>
            <label className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
              <Crown size={16} />
              Winner-only (pub counter)
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Players pick the winner only. X01 averages will not be recorded.
            </p>
          </div>
          <button
            onClick={() => setWinnerOnly((v) => !v)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 ${
              winnerOnly ? 'bg-green-600' : 'bg-slate-200 dark:bg-slate-700'
            }`}
            role="switch"
            aria-checked={winnerOnly}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition-transform ${
                winnerOnly ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>
      )}

      {/* Tournament format selection */}
      {isTournament && (
        <div className="space-y-3">
          <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            Tournament Format
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setTournamentFormat('league')}
              className={`py-2 px-3 rounded-lg text-sm font-bold border-2 transition-all ${
                tournamentFormat === 'league'
                  ? 'border-green-600 bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 shadow-sm'
                  : 'border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500'
              }`}
            >
              League (everyone plays everyone)
            </button>
            <button
              onClick={() => setTournamentFormat('cup')}
              className={`py-2 px-3 rounded-lg text-sm font-bold border-2 transition-all ${
                tournamentFormat === 'cup'
                  ? 'border-green-600 bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 shadow-sm'
                  : 'border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500'
              }`}
            >
              Cup (groups + knockout)
            </button>
          </div>
        </div>
      )}

      {/* Game Mode Selection */}
      <div className="space-y-3">
        <label className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Game Mode</label>
        <div className="grid grid-cols-3 gap-2">
          {Object.values(GameMode).map((m) => {
            const cricketBlocked = vsBot && m === GameMode.CRICKET;
            return (
            <button
              key={m}
              onClick={() => { if (!cricketBlocked) setMode(m); }}
              disabled={cricketBlocked}
              className={`py-3 px-2 rounded-lg font-bold text-sm transition-all border-2 leading-tight ${
                mode === m 
                  ? 'border-green-600 bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 shadow-md scale-105' 
                  : 'border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500 hover:border-slate-300 dark:hover:border-slate-500'
              } ${cricketBlocked ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              {m}
            </button>
            );
          })}
        </div>
      </div>

      {/* Checkout Mode Selection (Only for 301/501) */}
      {showCheckoutOptions && (
          <div className="space-y-3 animate-in fade-in slide-in-from-top-2">
              <label className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <Target size={16} /> Checkout Rule
              </label>
              <div className="grid grid-cols-2 gap-2">
                  <button
                      onClick={() => setCheckoutMode('Any')}
                      className={`py-2 px-3 rounded-lg font-bold text-sm transition-all border-2 flex flex-col items-center leading-tight ${
                          checkoutMode === 'Any'
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 shadow-sm'
                              : 'border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                      }`}
                  >
                      <span>Straight Out</span>
                      <span className="text-[10px] font-normal opacity-70">Finish on any number</span>
                  </button>
                  <button
                      onClick={() => setCheckoutMode('Double')}
                      className={`py-2 px-3 rounded-lg font-bold text-sm transition-all border-2 flex flex-col items-center leading-tight ${
                          checkoutMode === 'Double'
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 shadow-sm'
                              : 'border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                      }`}
                  >
                      <span>Double Out</span>
                      <span className="text-[10px] font-normal opacity-70">Finish on Double/Bull</span>
                  </button>
              </div>
          </div>
      )}

      {/* Cricket Mode Selection (Only for Cricket) */}
      {showCricketOptions && (
          <div className="space-y-3 animate-in fade-in slide-in-from-top-2">
              <label className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
                  <Scale size={16} /> Scoring Rule
              </label>
              <div className="grid grid-cols-2 gap-2">
                  <button
                      onClick={() => setCricketMode('Standard')}
                      className={`py-2 px-3 rounded-lg font-bold text-sm transition-all border-2 flex flex-col items-center leading-tight ${
                          cricketMode === 'Standard'
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 shadow-sm'
                              : 'border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                      }`}
                  >
                      <span className="flex items-center gap-1"><Trophy size={12}/> Basic</span>
                      <span className="text-[10px] font-normal opacity-70">Without points</span>
                  </button>
                  <button
                      onClick={() => setCricketMode('CutThroat')}
                      className={`py-2 px-3 rounded-lg font-bold text-sm transition-all border-2 flex flex-col items-center leading-tight ${
                          cricketMode === 'CutThroat'
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 shadow-sm'
                              : 'border-slate-100 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                      }`}
                  >
                      <span className="flex items-center gap-1"><Zap size={12}/> Counter</span>
                      <span className="text-[10px] font-normal opacity-70">Points to Opponents</span>
                  </button>
              </div>
          </div>
      )}


      {/* --- Player Management Section --- */}
      {!vsBot && (
      <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-700">
        <label className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Add Guest Player</label>
        <div className="flex gap-2">
            <input 
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder={isTournament ? "Guests not allowed in tournaments" : "Enter guest name..."}
                disabled={isTournament}
                className="flex-1 p-3 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-green-500 focus:border-green-500 disabled:bg-slate-50 dark:disabled:bg-slate-800/50 disabled:cursor-not-allowed"
            />
            <Button onClick={addGuestPlayer} disabled={!guestName.trim() || isTournament} className="h-auto">
                <Plus size={16} />
                Add
            </Button>
        </div>
        
        {isTournament && (
            <p className="text-xs text-slate-400 italic">Tournaments require all players to be registered users.</p>
        )}

        <div className="flex gap-2">
            <Button variant="outline" onClick={() => setIsFriendsModalOpen(true)} disabled={friendProfiles.length === 0} className="flex-1">
                <UserPlus size={16} className="mr-2" />
                 Add friends to lobby
            </Button>
            {userProfile && !matchPlayers.some(p => p.id === userProfile.id) && (
                <Button variant="outline" onClick={addCurrentUserToMatch} className="flex-1">
                    <Plus size={16} className="mr-2" />
                    Add Me
                </Button>
            )}
        </div>

      </div>
      )}

      {/* --- Match Roster --- */}
      <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-700">
        <label className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">Players for this Match ({matchPlayers.length}/{isTournament ? '8' : '5'})</label>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <DragDropContext onDragEnd={onDragEnd}>
            <Droppable droppableId="players">
              {(provided) => (
                <div {...provided.droppableProps} ref={provided.innerRef} className="p-2 space-y-2">
                  {matchPlayers.length === 0 && (
                      <p className="text-center text-slate-400 dark:text-slate-500 py-4 text-sm">Add players to begin.</p>
                  )}
                  {matchPlayers.map((player, index) => (
                    <Draggable key={player.id} draggableId={player.id} index={index}>
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.draggableProps}
                          className={`group flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 transition-shadow ${snapshot.isDragging ? 'shadow-lg' : ''}`}
                        >
                          <div className="flex items-center gap-3">
                            <div {...provided.dragHandleProps} className="cursor-grab text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400">
                              <GripVertical size={18} />
                            </div>
                            <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200">
                              {(player.username || player.email).substring(0, 2).toUpperCase()}
                            </div>
                            <div className="flex flex-col">
                              <span className="font-medium">{player.username || player.email}</span>
                              {(player.isBot || isBotPlayerId(player.id)) && (
                                <span className="text-xs text-blue-500 dark:text-blue-400">Bot</span>
                              )}
                              {player.isGuest && !player.isBot && !isBotPlayerId(player.id) && (
                                <span className="text-xs text-slate-400 dark:text-slate-500">Guest</span>
                              )}
                              {index === 0 && (
                                <span className="text-xs text-yellow-600 font-bold flex items-center gap-1"><Crown size={12} /> Starting Player</span>
                              )}
                            </div>
                          </div>
                          {!vsBot && (
                          <button onClick={() => removePlayerFromMatch(player.id)} className="p-1.5 rounded-full hover:bg-red-100 dark:hover:bg-red-900/20 text-slate-400 hover:text-red-600 opacity-50 group-hover:opacity-100 transition-opacity">
                              <Trash2 size={14} />
                          </button>
                          )}
                        </div>
                      )}
                    </Draggable>
                  ))}
                  {provided.placeholder}
                </div>
              )}
            </Droppable>
          </DragDropContext>
        </div>
      </div>

      {/* Cup configuration (groups + knockout) */}
      {isTournament && tournamentFormat === 'cup' && (
        <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-700">
          <label className="text-sm font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            Cup Format Settings
          </label>
          <div className="grid grid-cols-1 gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex-1">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  Number of groups
                </div>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, totalPlayers)}
                  value={setupCupGroupCount}
                  onChange={(e) =>
                    setSetupCupGroupCount(
                      Math.max(1, Math.min(Number(e.target.value) || 1, Math.max(1, totalPlayers)))
                    )
                  }
                  className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex-1">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  Players per group
                </div>
                <input
                  type="number"
                  min={2}
                  value={setupCupPlayersPerGroup}
                  onChange={(e) =>
                    setSetupCupPlayersPerGroup(Math.max(2, Number(e.target.value) || 2))
                  }
                  className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex-1">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  Players advancing per group
                </div>
                <input
                  type="number"
                  min={1}
                  value={setupCupAdvancingPerGroup}
                  onChange={(e) =>
                    setSetupCupAdvancingPerGroup(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <p
              className={`text-xs ${
                isCupConfigValid
                  ? 'text-slate-400 dark:text-slate-500'
                  : 'text-red-500 dark:text-red-400'
              }`}
            >
              Total advancing players = groups × advancing per group ={' '}
              {tournamentFormat === 'cup' ? totalAdvancingFromGroups : 0}. This number must be a
              power of two (2, 4, 8, 16, …) to create a valid knockout bracket.
            </p>
          </div>

          {showCupSeeding && (
            <div className="mt-2 space-y-2">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Seeding (last {CUP_SEEDING_RECENT_MATCHES} matches win rate)
              </div>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Auto-ranked by recent form. Drag to reorder — dealt top→bottom into groups (1→A, 2→B, …).
              </p>
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
                <DragDropContext onDragEnd={onCupSeedDragEnd}>
                  <Droppable droppableId="cup-seeding">
                    {(provided) => (
                      <div
                        {...provided.droppableProps}
                        ref={provided.innerRef}
                        className="divide-y divide-slate-100 dark:divide-slate-800"
                      >
                        {cupSeeding.map((entry, index) => {
                          const name =
                            entry.player.username ||
                            entry.player.email ||
                            entry.player.name ||
                            'Player';
                          const groupLetter = groupLetterForSeedIndex(
                            index,
                            setupCupGroupCount
                          );
                          const winPct =
                            entry.stats.games > 0
                              ? `${Math.round(entry.stats.winRate * 100)}%`
                              : '—';
                          return (
                            <Draggable
                              key={entry.player.id}
                              draggableId={`seed-${entry.player.id}`}
                              index={index}
                            >
                              {(dragProvided, snapshot) => (
                                <div
                                  ref={dragProvided.innerRef}
                                  {...dragProvided.draggableProps}
                                  className={`flex items-center gap-2 px-3 py-2.5 text-sm text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 ${
                                    snapshot.isDragging
                                      ? 'shadow-lg ring-1 ring-green-300 dark:ring-green-700'
                                      : ''
                                  }`}
                                >
                                  <div
                                    {...dragProvided.dragHandleProps}
                                    className="cursor-grab text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400 shrink-0"
                                  >
                                    <GripVertical size={18} />
                                  </div>
                                  <span className="w-7 h-7 shrink-0 rounded-full bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300 text-xs font-bold flex items-center justify-center">
                                    {index + 1}
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <div className="font-medium truncate">{name}</div>
                                    <div className="text-xs text-slate-400 dark:text-slate-500">
                                      {entry.stats.games > 0
                                        ? `${entry.stats.wins}/${entry.stats.games} wins · ${winPct}`
                                        : 'No recent matches'}
                                    </div>
                                  </div>
                                  <span className="shrink-0 text-xs font-semibold px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                    Group {groupLetter}
                                  </span>
                                </div>
                              )}
                            </Draggable>
                          );
                        })}
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </DragDropContext>
              </div>
            </div>
          )}
        </div>
      )}

      {/* --- Friends Modal --- */}
      {isFriendsModalOpen && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4 animate-in fade-in" onClick={() => setIsFriendsModalOpen(false)}>
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-sm" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center p-4 border-b border-slate-100 dark:border-slate-700">
                <h3 className="font-bold text-slate-800 dark:text-slate-100">Add Friends</h3>
                <button onClick={() => setIsFriendsModalOpen(false)} className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400">
                    <X size={18} />
                </button>
            </div>
            <div className="p-2 max-h-80 overflow-y-auto">
                {friendProfiles.length === 0 && (
                    <p className="text-center text-slate-400 dark:text-slate-500 py-8 text-sm">No friends to add.</p>
                )}
                {friendProfiles.map(friend => {
                    const alreadyAdded = matchPlayers.some(p => p.id === friend.id);
                    return (
                        <div
                            key={friend.id}
                            onClick={() => !alreadyAdded && addFriendToMatch(friend)}
                            className={`flex items-center gap-3 p-3 rounded-lg transition-colors ${alreadyAdded ? 'opacity-50 cursor-default' : 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800'} text-slate-700 dark:text-slate-200`}
                        >
                            <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 shrink-0">
                                {(friend.username || friend.email).substring(0, 2).toUpperCase()}
                            </div>
                            <span className="font-medium flex-1">{friend.username || friend.email}</span>
                            {alreadyAdded && (
                                <span className="text-xs font-semibold text-green-600 dark:text-green-400">Added ✓</span>
                            )}
                        </div>
                    );
                })}
            </div>
            <div className="p-3 border-t border-slate-100 dark:border-slate-700">
                <button
                    onClick={() => setIsFriendsModalOpen(false)}
                    className="w-full py-2.5 rounded-lg bg-green-600 hover:bg-green-500 text-white text-sm font-bold transition-colors"
                >
                    Done
                </button>
            </div>
          </div>
        </div>
      )}

      {/* --- Start Button --- */}
      <div className="pt-4">
        <Button 
          onClick={handleStart} 
          disabled={!canStart}
          className="w-full h-14 text-lg shadow-lg shadow-green-200"
        >
          {isTournament ? 'Create Tournament' : 'Start Match'}
        </Button>
      </div>
      
      {/* Mini stats preview */}
      {!isTournament && matchesPlayed > 0 && (
         <div className="pt-4 border-t border-slate-200 dark:border-slate-700 text-center">
            <p className="text-xs text-slate-400 dark:text-slate-500">Matches played: {matchesPlayed}</p>
         </div>
      )}
    </div>
  );
};
