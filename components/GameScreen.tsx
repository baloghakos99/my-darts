
import React, { useMemo, useState } from 'react';
import { useGame } from '../context/GameContext';
import { GameMode, Hit, PlayerScore } from '../types';
import { Button } from './Button';
import { calculateX01Remaining, CRICKET_NUMBERS, checkX01Bust } from '../utils/scoring';
import { Undo2, SkipForward, ChevronLeft, Trophy, Ban, Menu, RotateCcw, LogOut, Shuffle, SkipBack } from 'lucide-react';

const ScoreboardX01: React.FC<{ players: PlayerScore[]; activeIndex: number; playerProfiles: any[]; playerAverages: { [playerId: string]: number } }> = ({ players, activeIndex, playerProfiles, playerAverages }) => {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
      {players.map((p, idx) => {
        const isActive = idx === activeIndex;
        const name = playerProfiles.find(pl => pl.id === p.playerId)?.username || 'Unknown';
        const average = playerAverages[p.playerId] || 0;
        return (
          <div key={p.playerId} className={`relative flex flex-col items-center p-3 rounded-xl border-2 transition-all ${isActive ? 'bg-green-600 border-green-700 text-white shadow-md scale-105 z-10' : 'bg-white border-slate-200 text-slate-500'}`}>
            <span className="text-xs font-bold uppercase tracking-wider opacity-80 truncate w-full text-center">{name}</span>
            <span className="text-4xl font-mono font-bold tracking-tight">{p.currentScore}</span>
            <div className={`text-xs font-mono font-bold transition-colors ${isActive ? 'text-green-200' : 'text-slate-400'}`}>
              Avg: {average.toFixed(1)}
            </div>
            {isActive && <div className="absolute -bottom-1 w-2 h-2 bg-white rotate-45"></div>}
          </div>
        );
      })}
    </div>
  );
};

const ScoreboardCricket: React.FC<{ players: PlayerScore[]; activeIndex: number; playerProfiles: any[] }> = ({ players, activeIndex, playerProfiles }) => {
    // Cricket Scoreboard Logic: Needs a table or grid
    return (
      <div className="overflow-x-auto mb-4 bg-white rounded-xl border border-slate-200 shadow-sm">
        <table className="w-full text-center text-sm">
            <thead>
                <tr className="bg-slate-50 text-slate-500">
                    <th className="p-2 text-left">Player</th>
                    <th className="p-2">Score</th>
                    {CRICKET_NUMBERS.map(n => <th key={n} className="p-2 w-8">{n === 25 ? 'B' : n}</th>)}
                </tr>
            </thead>
            <tbody>
                {players.map((p, idx) => {
                     const isActive = idx === activeIndex;
                     const name = playerProfiles.find(pl => pl.id === p.playerId)?.username || 'Unknown';
                     return (
                         <tr key={p.playerId} className={`border-t border-slate-100 ${isActive ? 'bg-green-50' : ''}`}>
                             <td className={`p-2 text-left font-bold truncate max-w-[80px] ${isActive ? 'text-green-700' : 'text-slate-700'}`}>
                                 {isActive && "► "}{name}
                             </td>
                             <td className="p-2 font-mono font-bold text-lg text-green-700">{p.currentScore}</td>
                             {CRICKET_NUMBERS.map(num => {
                                 const marks = p.cricketMarks[num] || 0;
                                 let symbol = <span className="text-slate-200">·</span>;
                                 if (marks === 1) symbol = <span className="text-slate-800">/</span>;
                                 else if (marks === 2) symbol = <span className="text-slate-800">X</span>;
                                 else if (marks >= 3) symbol = <span className="text-green-600 font-bold">O</span>; // Closed
                                 
                                 return <td key={num} className="p-1">{symbol}</td>;
                             })}
                         </tr>
                     )
                })}
            </tbody>
        </table>
      </div>
    );
};

export const GameScreen: React.FC = () => {
  const { activeMatch, matchPlayerProfiles, addHit, nextPlayer, undoLastHit, rewindToPreviousTurn, endMatch, restartGame, quitGame, rotatePlayerOrder } = useGame();
  const [mobileTab, setMobileTab] = useState<'S' | 'D' | 'T'>('S'); // For mobile layout
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  console.log(activeMatch)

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
        <div className="flex flex-col items-center justify-center min-h-[70vh] space-y-8 p-6 text-center animate-in zoom-in-95 duration-300">
            <div className="w-32 h-32 bg-yellow-100 rounded-full flex items-center justify-center text-yellow-600 shadow-xl ring-8 ring-yellow-50">
                <Trophy size={64} />
            </div>
            <div className="space-y-2">
                <h2 className="text-4xl font-black text-slate-800 tracking-tight">Match Finished!</h2>
                <p className="text-xl text-slate-500">Winner</p>
                <p className="text-3xl font-bold text-green-600 font-[Roboto_Slab]">{winner?.username || 'Unknown'}</p>
            </div>

            {/* Final Scoreboard */}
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

            <Button size="lg" onClick={endMatch} className="w-full max-w-xs shadow-lg shadow-green-200">
                Finish Match
            </Button>
        </div>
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
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-baseline gap-2">
            <h2 className="text-xl font-bold text-slate-800 font-[Roboto_Slab]">{modeLabel}</h2>
            <span className="text-sm text-slate-400">Round {Math.floor(activeMatch.history.length / activeMatch.players.length) + 1}</span>
        </div>
        <div className="flex gap-2 items-center">
            <span className="bg-slate-100 px-3 py-1 rounded-full text-xs font-mono text-slate-600">
                Total: {activeMatch.currentTurnHits.reduce((sum, h) => sum + (h.value * h.multiplier), 0)}
            </span>
            <div className="relative">
                <button onClick={() => setIsMenuOpen(!isMenuOpen)} className="p-2 rounded-full hover:bg-slate-100">
                    <Menu size={20} />
                </button>
                {isMenuOpen && (
                    <div className="absolute right-0 mt-2 w-56 bg-white rounded-lg shadow-lg border border-slate-200 z-20 animate-in fade-in zoom-in-95">
                        <button 
                            onClick={() => { restartGame(); setIsMenuOpen(false); }}
                            className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3"
                        >
                            <RotateCcw size={16} /> Restart Match
                        </button>
                        <button 
                            onClick={() => { rotatePlayerOrder(); setIsMenuOpen(false); }}
                            disabled={activeMatch.history.length > 0}
                            className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <Shuffle size={16} /> Rotate Start Player
                        </button>
                        <button onClick={() => { quitGame(); setIsMenuOpen(false); }} className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 flex items-center gap-3 border-t border-slate-100">
                            <LogOut size={16} /> Quit Match
                        </button>
                    </div>
                )}
            </div>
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
                    {h.value === 0 ? 'MISS' : (h.isBull ? (h.multiplier === 2 ? 'DB' : 'SB') : (h.multiplier === 3 ? 'T' : h.multiplier === 2 ? 'D' : '') + h.value)}
                </div>
            ))}
             {activeMatch.currentTurnHits.length === 0 && (
                <span className="text-slate-300 text-sm italic">Throw your darts...</span>
            )}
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
            className={`flex-1 py-4 text-base font-bold transition-all ${isInputDisabled ? 'bg-green-700 ring-4 ring-green-100 ring-offset-0 shadow-lg animate-pulse' : 'bg-green-600 hover:bg-green-700'}`}
            onClick={nextPlayer}
        >
            Next Player <SkipForward className="ml-2 h-5 w-4" />
        </Button>
      </div>
    </div>
  );
};
