import React, { useMemo, useState } from 'react';
import { Undo2, SkipForward, Trophy, Ban, Menu, RotateCcw, LogOut, Shuffle, SkipBack, Delete } from 'lucide-react';
import { ScoreboardX01 } from './ScoreboardX01';
import { ScoreboardCricket } from './ScoreboardCricket';
import { GameMode } from '../types';
import { Button } from './Button';
import { checkX01Bust } from '../utils/scoring';
import { useGame } from '../context/GameContext';

export const GameScreen3: React.FC = () => {
  const { activeMatch, matchPlayerProfiles, addHit, nextPlayer, undoLastHit, rewindToPreviousTurn, endMatch, restartGame, quitGame, rotatePlayerOrder } = useGame();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');

  // Helper for display mode label
  const modeLabel = useMemo(() => {
      if (!activeMatch) return '';
      if (activeMatch.mode === GameMode.CRICKET) {
          return activeMatch.cricketMode === 'CutThroat' ? 'Cricket (Counter)' : 'Cricket (Basic)';
      }
      return `${activeMatch.mode} (${activeMatch.checkoutMode === 'Double' ? 'DO' : 'SO'})`;
  }, [activeMatch?.mode, activeMatch?.checkoutMode, activeMatch?.cricketMode]);

  const playerAverages = useMemo(() => {
    if (!activeMatch || activeMatch.mode === GameMode.CRICKET) return {};
    const averages: { [playerId: string]: number } = {};
    activeMatch.players.forEach(player => {
        const playerTurns = activeMatch.history.filter(turn => turn.playerId === player.playerId);
        if (playerTurns.length === 0) {
            averages[player.playerId] = 0;
            return;
        }
        const totalScore = playerTurns.reduce((total, turn) => {
            const turnScore = turn.hits.reduce((turnSum, hit) => turnSum + (hit.value * hit.multiplier), 0);
            return total + turnScore;
        }, 0);
        averages[player.playerId] = totalScore / playerTurns.length;
    });
    return averages;
  }, [activeMatch]);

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
    const score = inputValue === '' ? 0 : parseInt(inputValue, 10);
    if (isNaN(score)) return;

    const currentPlayerScore = activeMatch.players[activeMatch.currentTurnIndex].currentScore;
    const isDoubleOut = activeMatch.checkoutMode === 'Double';
    let value = score;
    let multiplier: 1 | 2 | 3 = 1;

    // FIX: Check for a valid double-out scenario.
    // If the entered score matches the remaining points, is even, and <= 40 (and not 25),
    // we can assume it was a valid double-out.
    if (isDoubleOut && currentPlayerScore === score && score <= 40 && score % 2 === 0) {
        value = score / 2;
        multiplier = 2;
    } else if (isDoubleOut && currentPlayerScore === 50 && score === 50) {
        // Handle Bullseye out
        value = 25;
        multiplier = 2;
    }

    addHit({ value, multiplier, isBull: value === 25 && multiplier === 2, timestamp: Date.now() });
    setInputValue('');
  };

  // Calculate turn state to disable inputs
  const turnLimitReached = activeMatch.currentTurnHits.length >= 1;
  const turnStartScore = activeMatch.turnStartPlayers[activeMatch.currentTurnIndex]?.currentScore;
  const isBust = activeMatch.mode !== GameMode.CRICKET && checkX01Bust(turnStartScore, activeMatch.currentTurnHits, activeMatch.checkoutMode);
  
  const isInputDisabled = turnLimitReached || isBust;

  // Win state
  if (activeMatch.isFinished) {
    const winner = matchPlayerProfiles.find(p => p.id === activeMatch.winnerId);
    const rankedPlayers = [...activeMatch.players].sort((a, b) => {
        if (activeMatch.mode === GameMode.CRICKET && activeMatch.cricketMode !== 'CutThroat') {
            return b.currentScore - a.currentScore; 
        }
        return a.currentScore - b.currentScore;
    });

    return (
        <div className="flex flex-col items-center justify-center min-h-[70vh] space-y-8 p-6 text-center animate-in zoom-in-95 duration-300">
            <div className="w-32 h-32 bg-yellow-100 rounded-full flex items-center justify-center text-yellow-600 shadow-xl ring-8 ring-yellow-50">
                <Trophy size={64} />
            </div>
            <div className="space-y-2">
                <h2 className="text-4xl font-black text-slate-800 tracking-tight">Match Finished!</h2>
                <p className="text-xl text-slate-500">Winner</p>
                <p className="text-3xl font-bold text-green-600 font-[Roboto_Slab]">{winner?.username || 'Unknown'}</p>
            </div>
            <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="bg-slate-50 px-4 py-2 text-xs font-bold text-slate-500 uppercase tracking-wider border-b border-slate-100">
                    Final Standings
                </div>
                {rankedPlayers.map((p, i) => {
                    const pName = matchPlayerProfiles.find(pl => pl.id === p.playerId)?.username || 'Unknown';
                    return (
                        <div key={p.playerId} className="flex justify-between items-center px-4 py-3 border-b border-slate-50 last:border-0">
                            <div className="flex items-center gap-3">
                                <span className="font-mono text-slate-400 text-sm">#{i + 1}</span>
                                <span className={`font-medium ${i === 0 ? 'text-green-700 font-bold' : 'text-slate-700'}`}>{pName}</span>
                            </div>
                            <span className="font-mono font-bold text-slate-800">{p.currentScore}</span>
                        </div>
                    );
                })}
            </div>
            <div className="flex flex-col gap-3 w-full max-w-xs">
                <Button size="lg" onClick={() => { 
                    endMatch();
                    restartGame(false);
                }} className="w-full" variant='outline'>
                    Rematch
                </Button>
                <Button size="lg" onClick={endMatch} className="w-full shadow-green-200">
                    Finish Match
                </Button>
                <Button size="lg" variant="ghost" onClick={undoLastHit} className="w-full text-slate-600">
                    Go Back & Edit
                </Button>
            </div>
        </div>
    );
  }

  return (
    <div className="flex flex-col h-full max-w-5xl mx-auto p-2 sm:p-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-baseline gap-2">
            <h2 className="text-xl font-bold text-slate-800 font-[Roboto_Slab]">{modeLabel}</h2>
            <span className="text-sm text-slate-400">Round {Math.floor(activeMatch.history.length / activeMatch.players.length) + 1}</span>
        </div>
        <div className="relative">
            <button onClick={() => setIsMenuOpen(!isMenuOpen)} className="p-2 rounded-full hover:bg-slate-100">
                <Menu size={20} />
            </button>
            {isMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-lg shadow-lg border border-slate-200 z-20 animate-in fade-in zoom-in-95">
                    <button onClick={() => { restartGame(); setIsMenuOpen(false); }} className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3">
                        <RotateCcw size={16} /> Restart Match
                    </button>
                    <button onClick={() => { rotatePlayerOrder(); setIsMenuOpen(false); }} disabled={activeMatch.history.length > 0} className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed">
                        <Shuffle size={16} /> Rotate Start Player
                    </button>
                    <button onClick={() => { quitGame(); setIsMenuOpen(false); }} className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 flex items-center gap-3 border-t border-slate-100">
                        <LogOut size={16} /> Quit Match
                    </button>
                </div>
            )}
        </div>
      </div>

      {/* Scoreboard */}
      {activeMatch.mode === GameMode.CRICKET ? (
          <ScoreboardCricket players={activeMatch.players} activeIndex={activeMatch.currentTurnIndex} playerProfiles={matchPlayerProfiles} />
      ) : (
          <ScoreboardX01 players={activeMatch.players} activeIndex={activeMatch.currentTurnIndex} playerProfiles={matchPlayerProfiles} playerAverages={playerAverages} />
      )}
      
      {/* Current Turn Feedback */}
      <div className="flex flex-col items-center justify-center mb-4 min-h-[3rem]">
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
        {turnLimitReached && !isBust && (
             <div className="text-green-600 font-bold text-xs uppercase tracking-wider animate-pulse">
                 Turn Complete
             </div>
        )}
      </div>

      {/* Input Area */}
      <div className="flex-1 flex flex-col items-center justify-center gap-4">
        <div className="w-full max-w-xs mx-auto">
            <div className="bg-slate-100 rounded-lg p-4 text-center mb-4">
                <span className="text-5xl font-mono font-bold text-slate-800 tracking-tight">{inputValue || '0'}</span>
                <p className="text-xs text-slate-400 uppercase font-bold tracking-wider">Enter Score</p>
            </div>

            <div className="grid grid-cols-3 gap-2">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => (
                    <button key={num} onClick={() => handleNumberPress(num)} disabled={isInputDisabled} className="h-16 bg-white rounded-lg text-2xl font-bold text-slate-700 shadow-sm border border-slate-200 hover:bg-slate-50 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                        {num}
                    </button>
                ))}
                <button onClick={handleBackspace} disabled={isInputDisabled} className="h-16 bg-white rounded-lg text-2xl font-bold text-slate-700 shadow-sm border border-slate-200 flex items-center justify-center hover:bg-slate-50 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                    <Delete size={24} />
                </button>
                <button onClick={() => handleNumberPress(0)} disabled={isInputDisabled} className="h-16 bg-white rounded-lg text-2xl font-bold text-slate-700 shadow-sm border border-slate-200 hover:bg-slate-50 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                    0
                </button>
                <button onClick={handleEnter} disabled={isInputDisabled} className="h-16 bg-green-600 text-white rounded-lg text-lg font-bold shadow-md hover:bg-green-700 active:scale-95 transition-all flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed">
                    Enter
                </button>
            </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="sticky bottom-0 bg-white/90 backdrop-blur-sm border-t border-slate-200 p-4 -mx-4 sm:mx-0 mt-4 flex gap-3 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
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
            className={`flex-1 py-4 text-base font-bold transition-all ${isInputDisabled ? 'bg-green-700 ring-4 ring-green-100 ring-offset-0 shadow-lg animate-pulse' : 'bg-green-600 hover:bg-green-700'}`}
            onClick={nextPlayer} // The button is only clickable when the turn is complete
            disabled={!isInputDisabled}
        >
            Next Player <SkipForward className="ml-2 h-5 w-4" />
        </Button>
      </div>
    </div>
  );
};