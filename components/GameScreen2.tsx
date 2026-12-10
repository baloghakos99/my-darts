import React, { useEffect, useMemo, useState } from 'react';
import { Undo2, SkipForward, Ban, SkipBack } from 'lucide-react';
import { ScoreboardX01 } from './ScoreboardX01';
import { GameMode, isBotPlayerId } from '../types';
import { Button } from './Button';
import { checkX01Bust } from '../utils/scoring';
import { useGame } from '../context/GameContext';
import { MatchFinishedScreen } from './MatchFinishedScreen';
import { GameHeader } from './GameHeader';
import { CameraPairPanel } from './CameraPairPanel';
import { CameraProposalBar } from './CameraProposalBar';
import { useAuth } from '../context/AuthContext';
import { CheckoutSuggestion } from './CheckoutSuggestion';
import { WinnerOnlyMatchPicker } from './WinnerOnlyMatchPicker';

type GameViewMode = 'all-in-one' | 'tabs' | 'per-turn';

export const GameScreen2: React.FC = () => {
  const { activeMatch, matchPlayerProfiles, addHit, nextPlayer, undoLastHit, rewindToPreviousTurn, endMatch, restartGame, quitGame, rotatePlayerOrder, selectWinnerOnly, playBotTurn } = useGame();
  const [mobileTab, setMobileTab] = useState<'S' | 'D' | 'T'>('S'); // For mobile layout
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { userProfile, updateSettings, profileLoading } = useAuth();

  // Helper for display mode label
  // FIX: Moved useMemo above the conditional return to prevent React Hook Error #300
  const modeLabel = useMemo(() => {
    if (!activeMatch) return '';
    return `${activeMatch.mode} (${activeMatch.checkoutMode === 'Double' ? 'DO' : 'SO'})`;
  }, [activeMatch?.mode, activeMatch?.checkoutMode]);

  const playerAverages = useMemo(() => {
    const averages: { [playerId: string]: number } = {};
    if (!activeMatch) return averages;
    const checkoutMode = activeMatch.checkoutMode ?? 'Any';

    activeMatch.players.forEach(player => {
        const playerTurns = activeMatch.history.filter(turn => turn.playerId === player.playerId);
        
        if (playerTurns.length === 0) {
            averages[player.playerId] = 0;
            return;
        }

        const totalScore = playerTurns.reduce((total, turn) => {
            const bust =
              !!turn.isBust ||
              checkX01Bust(turn.startScore, turn.hits ?? [], checkoutMode);
            if (bust) return total; // bust counts as 0
            const turnScore = turn.hits.reduce((turnSum, hit) => turnSum + (hit.value * hit.multiplier), 0);
            return total + turnScore;
        }, 0);

        averages[player.playerId] = totalScore / playerTurns.length;
    });
    return averages;
  }, [activeMatch]);

  const currentViewMode: GameViewMode = (userProfile?.settings?.gameViewMode as GameViewMode) || 'all-in-one';

  const handleViewModeChange = async (mode: GameViewMode) => {
    if (profileLoading) return;
    if (mode === currentViewMode) return;
    try {
      await updateSettings({ gameViewMode: mode });
    } catch (error) {
      console.error('Failed to update game view mode:', error);
    }
  };

  const currentPlayerId = activeMatch?.players[activeMatch.currentTurnIndex]?.playerId;
  const isBotTurn =
    !!activeMatch?.isBotMatch &&
    !!currentPlayerId &&
    isBotPlayerId(currentPlayerId) &&
    !activeMatch.isFinished;

  useEffect(() => {
    if (!activeMatch || !isBotTurn) return;
    if (activeMatch.currentTurnHits.length > 0) return;
    const t = window.setTimeout(() => playBotTurn(), 600);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeMatch?.id,
    activeMatch?.currentTurnIndex,
    activeMatch?.isFinished,
    activeMatch?.currentTurnHits.length,
    isBotTurn,
  ]);

  if (!activeMatch) return null;

  // Calculate turn state to disable inputs
  const turnLimitReached = activeMatch.currentTurnHits.length >= 3;
  const turnStartScore = activeMatch.turnStartPlayers[activeMatch.currentTurnIndex]?.currentScore;
  const isBust = activeMatch.mode !== GameMode.CRICKET && checkX01Bust(turnStartScore, activeMatch.currentTurnHits, activeMatch.checkoutMode);
  
  const isInputDisabled = turnLimitReached || isBust || isBotTurn;

  const winnerOnlyMode = !!activeMatch.winnerOnly;
  const winnerOnlyActive = winnerOnlyMode && !activeMatch.isFinished;

  if (winnerOnlyActive) {
    return (
      <div className="flex flex-col h-full max-w-5xl mx-auto p-2 sm:p-4">
        <GameHeader
          modeLabel={modeLabel}
          activeMatch={activeMatch}
          isMenuOpen={isMenuOpen}
          setIsMenuOpen={setIsMenuOpen}
          restartGame={restartGame}
          rotatePlayerOrder={rotatePlayerOrder}
          quitGame={quitGame}
          turnTotal={activeMatch.currentTurnHits.reduce((sum, h) => sum + (h.value * h.multiplier), 0)}
        />
        <WinnerOnlyMatchPicker
          players={activeMatch.players}
          matchPlayerProfiles={matchPlayerProfiles}
          onSelectWinner={selectWinnerOnly}
        />
      </div>
    );
  }

  // Win state
  if (activeMatch.isFinished) {
    const winner = matchPlayerProfiles.find(p => p.id === activeMatch.winnerId);
    // Sort players by score/rank for final display
    const rankedPlayers = winnerOnlyMode && activeMatch.winnerId
      ? (() => {
          const winnerPlayer = activeMatch.players.find((p) => p.playerId === activeMatch.winnerId);
          const rest = activeMatch.players.filter((p) => p.playerId !== activeMatch.winnerId);
          return winnerPlayer ? [winnerPlayer, ...rest] : activeMatch.players;
        })()
      : [...activeMatch.players].sort((a, b) => {
          return a.currentScore - b.currentScore;
        });

    return (
      <MatchFinishedScreen
        winner={winner}
        rankedPlayers={rankedPlayers}
        matchPlayerProfiles={matchPlayerProfiles}
        endMatch={endMatch}
        undoLastHit={undoLastHit}
        isTournamentMatch={!!activeMatch.tournamentId}
        winnerOnlyMode={winnerOnlyMode}
      />
    );
  }

  // Render Keypads
  const renderNumberGrid = (multiplier: 1 | 2 | 3) => {
    const nums = Array.from({ length: 20 }, (_, i) => i + 1);
        
    return (
      <div className="grid grid-cols-10 gap-1 sm:gap-1.5">
        {nums.map(num => (
          <button
            key={num}
            disabled={isInputDisabled}
            onClick={() => addHit({ value: num, multiplier, isBull: false, timestamp: Date.now() })}
            className={`relative text-sm sm:text-base
              h-12 sm:h-14 rounded-md font-bold shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed
              ${!isInputDisabled && multiplier === 1 ? 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700' : ''}
              ${!isInputDisabled && multiplier === 2 ? 'bg-green-50 dark:bg-green-900/40 border border-green-200 dark:border-green-800 text-slate-800 dark:text-green-200 hover:bg-green-100 dark:hover:bg-green-900/60' : ''}
              ${!isInputDisabled && multiplier === 3 ? 'bg-green-100 dark:bg-green-900/60 border border-green-300 dark:border-green-700 text-slate-800 dark:text-green-100 hover:bg-green-200 dark:hover:bg-green-900/80' : ''}
            `}
          >
            {num}
            {multiplier > 1 && (
              <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 flex gap-0.5">
                <div className="w-1 h-1 bg-current rounded-full"></div>
                <div className="w-1 h-1 bg-current rounded-full"></div>
                {multiplier === 3 && (
                  <div className="w-1 h-1 bg-current rounded-full"></div>
                )}
              </div>
            )}
          </button>
        ))}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full max-w-5xl mx-auto p-2 sm:p-4">
      <GameHeader
        modeLabel={modeLabel}
        activeMatch={activeMatch}
        isMenuOpen={isMenuOpen}
        setIsMenuOpen={setIsMenuOpen}
        restartGame={restartGame}
        rotatePlayerOrder={rotatePlayerOrder}
        quitGame={quitGame}
        turnTotal={activeMatch.currentTurnHits.reduce((sum, h) => sum + (h.value * h.multiplier), 0)}
      />
      <CameraPairPanel />
      <CameraProposalBar />

      {/* X01 View Mode Switcher */}
      <div className="flex justify-center mb-3">
        <div className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 p-1 text-xs">
          <button
            type="button"
            onClick={() => handleViewModeChange('all-in-one')}
            className={`px-3 py-1 rounded-full font-semibold transition-colors ${
              currentViewMode === 'all-in-one'
                ? 'bg-white dark:bg-slate-900 text-green-700 dark:text-green-400 shadow'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Throw
          </button>
          <button
            type="button"
            onClick={() => handleViewModeChange('per-turn')}
            className={`ml-1 px-3 py-1 rounded-full font-semibold transition-colors ${
              currentViewMode === 'per-turn'
                ? 'bg-white dark:bg-slate-900 text-green-700 dark:text-green-400 shadow'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Round
          </button>
        </div>
      </div>

      {/* Scoreboard */}
      <ScoreboardX01 players={activeMatch.players} activeIndex={activeMatch.currentTurnIndex} playerProfiles={matchPlayerProfiles} playerAverages={playerAverages} />
      <CheckoutSuggestion activeMatch={activeMatch} />
      
      {/* Current Turn Feedback */}
      <div className="flex flex-col items-center justify-center mb-4 min-h-[3rem]">
        <div className="flex gap-2 mb-1 min-h-[28px]">
            {activeMatch.currentTurnHits.map((h, i) => (
                <div key={i} className="px-3 py-1 bg-slate-800 dark:bg-slate-700 text-white text-sm font-bold rounded shadow-sm animate-in fade-in slide-in-from-bottom-2">
                    {h.value === 0 ? 'MISS' : (h.isBull ? (h.multiplier === 2 ? 'DB' : 'SB') : (h.multiplier === 3 ? 'T' : h.multiplier === 2 ? 'D' : '') + h.value)}
                </div>
            ))}
             {activeMatch.currentTurnHits.length === 0 && (
                <span className="text-slate-400 text-sm italic">Throw your darts...</span>
            )}
        </div>
        {isBust && (
             <div className="flex items-center gap-2 text-red-600 font-bold text-sm animate-bounce">
                 <Ban size={16} /> BUST
             </div>
        )}
        {turnLimitReached && !isBust && !activeMatch.isFinished && (
             <div className="text-green-600 font-bold text-xs uppercase tracking-wider animate-pulse">
                 Turn Complete
             </div>
        )}
      </div>

      {/* Input Areas */}
      <div className="flex-1 flex flex-col gap-4">
        
        {/* Keypad Container - Responsive */}
        <div className="flex-1 overflow-y-auto">
            {/* Mobile View: All sections in one column */}
            <div className="lg:hidden space-y-1">
                <div className="space-y-1">
                    {renderNumberGrid(1)}
                </div>
                <div className="space-y-1">
                    {renderNumberGrid(2)}
                </div>
                <div className="space-y-1">
                    {renderNumberGrid(3)}
                </div>
                    <div className="grid grid-cols-2 gap-1 mt-10">
                        <button disabled={isInputDisabled} onClick={() => addHit({ value: 25, multiplier: 1, isBull: true, timestamp: Date.now() })} className={`h-10 font-bold rounded-md shadow-md transition-all leading-tight mt-2 ${isInputDisabled ? 'bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 opacity-50' : 'bg-green-600 text-white active:scale-95'}`}>25</button>
                        <button disabled={isInputDisabled} onClick={() => addHit({ value: 25, multiplier: 2, isBull: true, timestamp: Date.now() })} className={`h-10 font-bold rounded-md shadow-md transition-all leading-tight mt-2 ${isInputDisabled ? 'bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 opacity-50' : 'bg-red-600 text-white active:scale-95'}`}>BULL (50)</button>
                    </div>
            </div>

            {/* Desktop View: Show all side-by-side */}
            <div className="hidden lg:grid grid-cols-3 gap-6">
                <div className="space-y-2">
                    <div className="text-center font-bold text-slate-400 dark:text-slate-500 text-sm mb-2">SINGLES</div>
                    {renderNumberGrid(1)}
                    <div className="grid grid-cols-2 gap-2 mt-2">
                        <button disabled={isInputDisabled} onClick={() => addHit({ value: 25, multiplier: 1, isBull: true, timestamp: Date.now() })} className={`h-12 font-bold rounded-md transition-all leading-tight ${isInputDisabled ? 'bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 opacity-50' : 'bg-green-600 text-white active:scale-95'}`}>25</button>
                        <button disabled={isInputDisabled} onClick={() => addHit({ value: 25, multiplier: 2, isBull: true, timestamp: Date.now() })} className={`h-12 font-bold rounded-md transition-all leading-tight ${isInputDisabled ? 'bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 opacity-50' : 'bg-red-600 text-white active:scale-95'}`}>50</button>
                    </div>
                </div>
                <div className="space-y-2">
                    <div className="text-center font-bold text-slate-400 dark:text-slate-500 text-sm mb-2">DOUBLES</div>
                    {renderNumberGrid(2)}
                </div>
                <div className="space-y-2">
                    <div className="text-center font-bold text-slate-400 dark:text-slate-500 text-sm mb-2">TRIPLES</div>
                    {renderNumberGrid(3)}
                </div>
            </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="sticky bottom-0 bg-white/90 dark:bg-slate-950/90 backdrop-blur-sm border-t border-slate-200 dark:border-slate-800 p-4 -mx-4 sm:mx-0 mt-4 flex gap-3 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
        {activeMatch.currentTurnHits.length > 0 ? (
            <Button variant="outline" size="lg" className="flex-1 py-4 text-base" onClick={undoLastHit}>
                <Undo2 className="mr-2 h-5 w-5" /> Undo
            </Button>
        ) : (
            <Button 
                variant="outline" 
                size="lg" 
                className="flex-1 py-4 text-base" 
                onClick={rewindToPreviousTurn} 
                disabled={activeMatch.history.length === 0}>
                <SkipBack className="mr-2 h-5 w-4" /> Prev Player
            </Button>
        )}
        <Button 
            variant="primary" 
            size="lg" 
            className={`flex-1 py-4 text-base font-bold transition-all ${isInputDisabled && !isBotTurn && !activeMatch.isFinished ? 'bg-green-700 ring-4 ring-green-100 ring-offset-0 shadow-lg animate-pulse' : 'bg-green-600 hover:bg-green-700'}`}
            onClick={nextPlayer}
            disabled={isBotTurn}
        >
            {isBotTurn ? 'Bot throwing…' : <>Next Player <SkipForward className="ml-2 h-5 w-4" /></>}
        </Button>
      </div>
    </div>
  );
};