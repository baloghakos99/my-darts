import React, { useMemo, useState } from 'react';
import { Undo2, SkipForward, Ban, SkipBack } from 'lucide-react';
import { ScoreboardX01 } from './ScoreboardX01';
import { ScoreboardCricket } from './ScoreboardCricket';
import { GameMode } from '../types';
import { Button } from './Button';
import { checkX01Bust } from '../utils/scoring';
import { useGame } from '../context/GameContext';
import { MatchFinishedScreen } from './MatchFinishedScreen';
import { GameHeader } from './GameHeader';

export const GameScreen: React.FC = () => {
  const { activeMatch, matchPlayerProfiles, addHit, nextPlayer, undoLastHit, rewindToPreviousTurn, endMatch, restartGame, quitGame, rotatePlayerOrder } = useGame();
  const [mobileTab, setMobileTab] = useState<'S' | 'D' | 'T'>('S'); // For mobile layout
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // Helper for display mode label
  // FIX: Moved useMemo above the conditional return to prevent React Hook Error #300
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

  // Calculate turn state to disable inputs
  const turnLimitReached = activeMatch.currentTurnHits.length >= 3;
  const turnStartScore = activeMatch.turnStartPlayers[activeMatch.currentTurnIndex]?.currentScore;
  const isBust = activeMatch.mode !== GameMode.CRICKET && checkX01Bust(turnStartScore, activeMatch.currentTurnHits, activeMatch.checkoutMode);
  
  const isInputDisabled = turnLimitReached || isBust;

  // Win state
  if (activeMatch.isFinished) {
    const winner = matchPlayerProfiles.find(p => p.id === activeMatch.winnerId);
    // Sort players by score/rank for final display
    const rankedPlayers = [...activeMatch.players].sort((a, b) => {
        // For X01, lowest score is best (0). For Cricket, Standard=Highest, CutThroat=Lowest
        if (activeMatch.mode === GameMode.CRICKET && activeMatch.cricketMode !== 'CutThroat') {
            return b.currentScore - a.currentScore; 
        }
        return a.currentScore - b.currentScore;
    });

    return (
      <MatchFinishedScreen
        winner={winner}
        rankedPlayers={rankedPlayers}
        matchPlayerProfiles={matchPlayerProfiles}
        endMatch={endMatch}
        restartGame={restartGame}
        undoLastHit={undoLastHit}
      />
    );
  }

  // Render Keypads
  const renderNumberGrid = (multiplier: 1 | 2 | 3) => {
    const isCricket = activeMatch.mode === GameMode.CRICKET;
    // For Cricket, show only target numbers (20-15) in descending order
    const nums = isCricket 
        ? [20, 19, 18, 17, 16, 15]
        : Array.from({ length: 20 }, (_, i) => i + 1);
        
    return (
      <div className={`grid ${isCricket ? 'grid-cols-3' : 'grid-cols-5'} gap-1.5 sm:gap-2`}>
        {nums.map(num => (
          <button
            key={num}
            disabled={isInputDisabled}
            onClick={() => addHit({ value: num, multiplier, isBull: false, timestamp: Date.now() })}
            className={`leading-tight
              h-12 sm:h-14 rounded-md font-bold text-lg shadow-sm transition-all
              ${!isInputDisabled && multiplier === 1 ? 'bg-white border border-slate-200 text-slate-800 hover:bg-slate-50' : ''}
              ${!isInputDisabled && multiplier === 2 ? 'bg-blue-50 border border-blue-200 text-blue-800 hover:bg-blue-100' : ''}
              ${!isInputDisabled && multiplier === 3 ? 'bg-purple-50 border border-purple-200 text-purple-800 hover:bg-purple-100' : ''}
            `}
          >
            {multiplier === 1 ? num : multiplier === 2 ? `D${num}` : `T${num}`}
          </button>
        ))}
        {/* Miss Button for Cricket Singles */}
        {isCricket && multiplier === 1 && (
            <button
                disabled={isInputDisabled}
                onClick={() => addHit({ value: 0, multiplier: 1, isBull: false, timestamp: Date.now() })}
                className={`leading-tight
                    col-span-3 h-12 sm:h-14 rounded-md font-bold text-lg shadow-sm transition-all border border-slate-200 text-slate-400 mt-2
                    ${isInputDisabled ? 'opacity-40 cursor-not-allowed bg-slate-100' : 'bg-slate-50 hover:bg-slate-100 active:scale-95'}
                `}
            >
                MISS
            </button>
        )}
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

      {/* Scoreboard */}
      {activeMatch.mode === GameMode.CRICKET ? (
          <ScoreboardCricket players={activeMatch.players} activeIndex={activeMatch.currentTurnIndex} playerProfiles={matchPlayerProfiles} />
      ) : (
          <ScoreboardX01 players={activeMatch.players} activeIndex={activeMatch.currentTurnIndex} playerProfiles={matchPlayerProfiles} playerAverages={playerAverages} />
      )}
      
      {/* Current Turn Feedback */}
      <div className="flex flex-col items-center justify-center mb-4 min-h-[3rem]">
        <div className="flex gap-2 mb-1 min-h-[28px]">
            {activeMatch.currentTurnHits.map((h, i) => (
                <div key={i} className="px-3 py-1 bg-slate-800 text-white text-sm font-bold rounded shadow-sm animate-in fade-in slide-in-from-bottom-2">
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
        
        {/* Mobile Tabs */}
        <div className="lg:hidden flex rounded-lg bg-slate-100 p-1 mb-2">
            {['S', 'D', 'T'].map((t) => (
                <button
                    key={t}
                    onClick={() => setMobileTab(t as any)}
                    className={`flex-1 py-2 text-sm font-bold rounded-md transition-all leading-tight ${mobileTab === t ? 'bg-white shadow text-slate-900' : 'text-slate-400'}`}
                >
                    {t === 'S' ? 'Single' : t === 'D' ? 'Double' : 'Triple'}
                </button>
            ))}
        </div>

        {/* Keypad Container - Responsive */}
        <div className="flex-1 overflow-y-auto">
            {/* Mobile View: Show only selected tab */}
            <div className="lg:hidden">
                {mobileTab === 'S' && (
                    <div className="space-y-3">
                        {renderNumberGrid(1)}
                        <div className="grid grid-cols-2 gap-2 mt-2">
                            <button disabled={isInputDisabled} onClick={() => addHit({ value: 25, multiplier: 1, isBull: true, timestamp: Date.now() })} className={`h-14 font-bold rounded-md shadow-md transition-all leading-tight ${isInputDisabled ? 'bg-slate-200 text-slate-400 opacity-50' : 'bg-green-600 text-white active:scale-95'}`}>25</button>
                            <button disabled={isInputDisabled} onClick={() => addHit({ value: 25, multiplier: 2, isBull: true, timestamp: Date.now() })} className={`h-14 font-bold rounded-md shadow-md transition-all leading-tight ${isInputDisabled ? 'bg-slate-200 text-slate-400 opacity-50' : 'bg-red-600 text-white active:scale-95'}`}>BULL (50)</button>
                        </div>
                    </div>
                )}
                {mobileTab === 'D' && renderNumberGrid(2)}
                {mobileTab === 'T' && renderNumberGrid(3)}
            </div>
            {/* Desktop View: Show all side-by-side */}
            <div className="hidden lg:grid grid-cols-3 gap-6">
                <div className="space-y-2">
                    <div className="text-center font-bold text-slate-400 text-sm mb-2">SINGLES</div>
                    {renderNumberGrid(1)}
                    <div className="grid grid-cols-2 gap-2 mt-2">
                        <button disabled={isInputDisabled} onClick={() => addHit({ value: 25, multiplier: 1, isBull: true, timestamp: Date.now() })} className={`h-12 font-bold rounded-md transition-all leading-tight ${isInputDisabled ? 'bg-slate-200 text-slate-400 opacity-50' : 'bg-green-600 text-white active:scale-95'}`}>25</button>
                        <button disabled={isInputDisabled} onClick={() => addHit({ value: 25, multiplier: 2, isBull: true, timestamp: Date.now() })} className={`h-12 font-bold rounded-md transition-all leading-tight ${isInputDisabled ? 'bg-slate-200 text-slate-400 opacity-50' : 'bg-red-600 text-white active:scale-95'}`}>50</button>
                    </div>
                </div>
                <div className="space-y-2">
                    <div className="text-center font-bold text-slate-400 text-sm mb-2">DOUBLES</div>
                    {renderNumberGrid(2)}
                </div>
                <div className="space-y-2">
                    <div className="text-center font-bold text-slate-400 text-sm mb-2">TRIPLES</div>
                    {renderNumberGrid(3)}
                </div>
            </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="sticky bottom-0 bg-white/90 backdrop-blur-sm border-t border-slate-200 p-4 -mx-4 sm:mx-0 mt-4 flex gap-3 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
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
            className={`flex-1 py-4 text-base font-bold transition-all ${isInputDisabled && !activeMatch.isFinished ? 'bg-green-700 ring-4 ring-green-100 ring-offset-0 shadow-lg animate-pulse' : 'bg-green-600 hover:bg-green-700'}`}
            onClick={nextPlayer}
        >
            Next Player <SkipForward className="ml-2 h-5 w-4" />
        </Button>
      </div>
    </div>
  );
};