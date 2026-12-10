import React, { useEffect, useMemo, useState } from 'react';
import { Undo2, SkipForward, Ban, SkipBack, Delete } from 'lucide-react';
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

export const GameScreen3: React.FC = () => {
  const { activeMatch, matchPlayerProfiles, addHit, nextPlayer, undoLastHit, rewindToPreviousTurn, endMatch, restartGame, quitGame, rotatePlayerOrder, selectWinnerOnly, playBotTurn } = useGame();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const { userProfile, updateSettings, profileLoading } = useAuth();

  // Helper for display mode label
  const modeLabel = useMemo(() => {
    if (!activeMatch) return '';
    return `${activeMatch.mode} (${activeMatch.checkoutMode === 'Double' ? 'DO' : 'SO'})`;
  }, [activeMatch?.mode, activeMatch?.checkoutMode]);

  const playerAverages = useMemo(() => {
    const averages: { [playerId: string]: number } = {};
    const checkoutMode = activeMatch?.checkoutMode ?? 'Any';
    activeMatch?.players.forEach(player => {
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

  const currentViewMode: GameViewMode = (userProfile?.settings?.gameViewMode as GameViewMode) || 'per-turn';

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

  const handleNumberPress = (num: number) => {
    setInputValue(prev => {
      const newValue = prev + num.toString();
      const score = parseInt(newValue, 10);
      if (score > 180) return '180';
      return newValue;
    });
  };

  const handleBackspace = () => {
    setInputValue(prev => prev.slice(0, -1));
  };

  const handleEnter = () => {
    // If nothing was entered, do not record a 0-score hit
    if (inputValue === '') return;

    const score = parseInt(inputValue, 10);
    if (isNaN(score)) return;

    // Round mode records one combined visit total (up to 3 darts).
    // Bust/checkout validation for Double Out uses isTurnScore so multi-dart
    // finishes (e.g. 51 → 19 + D16) are accepted, not only single doubles/bull.
    addHit({
      value: score,
      multiplier: 1,
      isBull: false,
      isTurnScore: true,
      timestamp: Date.now(),
    });
    setInputValue('');
  };

  // Calculate turn state to disable inputs
  const turnLimitReached = activeMatch.currentTurnHits.length >= 1;
  const turnStartScore = activeMatch.turnStartPlayers[activeMatch.currentTurnIndex]?.currentScore;
  const isBust = activeMatch.mode !== GameMode.CRICKET && checkX01Bust(turnStartScore, activeMatch.currentTurnHits, activeMatch.checkoutMode);
  
  const winnerOnlyMode = !!activeMatch.winnerOnly;
  const winnerOnlyActive = winnerOnlyMode && !activeMatch.isFinished;

  const isInputDisabled = winnerOnlyActive || turnLimitReached || isBust || isBotTurn;
  const showTurnFeedback =
    activeMatch.currentTurnHits.length > 0 ||
    isBust ||
    (turnLimitReached && !isBust && !activeMatch.isFinished);

  // Physical keyboard: digits/Backspace while entering; Enter submits, then Next Player
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (activeMatch.isFinished || isBotTurn) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        if (!isInputDisabled) {
          handleEnter();
        } else if (turnLimitReached || isBust) {
          nextPlayer();
        }
        return;
      }

      if (isInputDisabled) return;

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleNumberPress(Number(e.key));
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isInputDisabled,
    activeMatch.isFinished,
    isBotTurn,
    turnLimitReached,
    isBust,
    inputValue,
    nextPlayer,
  ]);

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
      {showTurnFeedback && (
        <div className="flex flex-col items-center justify-center mb-2">
          <div className="flex gap-2 mb-1">
              {activeMatch.currentTurnHits.map((h, i) => (
                  <div key={i} className="px-3 py-1 bg-slate-800 text-white text-sm font-bold rounded shadow-sm animate-in fade-in slide-in-from-bottom-2">
                      {h.value}
                  </div>
              ))}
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
      )}

      {/* Input Area */}
      {!isInputDisabled && (
        <div className="flex-1 flex flex-col items-center justify-center gap-2">
          <div className="w-full max-w-xs mx-auto">
              <div className="bg-slate-100 dark:bg-slate-900 rounded-lg px-3 py-2 text-center mb-2">
                  <span className="text-3xl sm:text-4xl font-mono font-bold text-slate-800 dark:text-slate-100 tracking-tight">
                    {inputValue || '0'}
                  </span>
                  <p className="text-[0.65rem] sm:text-xs text-slate-400 dark:text-slate-500 uppercase font-bold tracking-wider">
                    Enter Score
                  </p>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => (
                      <button
                        key={num}
                        onClick={() => handleNumberPress(num)}
                        disabled={isInputDisabled}
                        className="h-12 sm:h-14 bg-white dark:bg-slate-800 rounded-lg text-xl font-bold text-slate-700 dark:text-slate-100 shadow-sm border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                          {num}
                      </button>
                  ))}
                  <button
                    onClick={handleBackspace}
                    disabled={isInputDisabled}
                    className="h-12 sm:h-14 bg-white dark:bg-slate-800 rounded-lg text-xl font-bold text-slate-700 dark:text-slate-100 shadow-sm border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                      <Delete size={24} />
                  </button>
                  <button
                    onClick={() => handleNumberPress(0)}
                    disabled={isInputDisabled}
                    className="h-12 sm:h-14 bg-white dark:bg-slate-800 rounded-lg text-xl font-bold text-slate-700 dark:text-slate-100 shadow-sm border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    0
                  </button>
                  <button
                    onClick={handleEnter}
                    disabled={isInputDisabled}
                    className="h-12 sm:h-14 bg-green-600 text-white rounded-lg text-base font-bold shadow-md hover:bg-green-700 active:scale-95 transition-all flex items-center justify-center disabled:bg-green-600/40 disabled:cursor-not-allowed"
                  >
                      Enter
                  </button>
              </div>
          </div>
        </div>
      )}

      {/* Action Bar */}
      <div className="sticky bottom-0 bg-white/90 dark:bg-slate-950/90 backdrop-blur-sm border-t border-slate-200 dark:border-slate-800 p-4 -mx-4 sm:mx-0 mt-4 flex gap-3 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
        {activeMatch.currentTurnHits.length > 0 ? (
            <Button variant="outline" size="lg" className="flex-1 py-4 text-base" onClick={() => { undoLastHit(); setInputValue(''); }}>
                <Undo2 className="mr-2 h-5 w-5" /> Undo Last Hit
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
            onClick={nextPlayer} // The button is only clickable when the turn is complete
            disabled={!isInputDisabled || isBotTurn}
        >
            {isBotTurn ? 'Bot throwing…' : <>Next Player <SkipForward className="ml-2 h-5 w-4" /></>}
        </Button>
      </div>
    </div>
  );
};