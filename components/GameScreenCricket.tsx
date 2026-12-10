import React, { useMemo, useState } from 'react';
import { Undo2, SkipForward, SkipBack } from 'lucide-react';
import { Button } from './Button';
import { useGame } from '../context/GameContext';
import { MatchFinishedScreen } from './MatchFinishedScreen';
import { GameHeader } from './GameHeader';
import { CameraPairPanel } from './CameraPairPanel';
import { CameraProposalBar } from './CameraProposalBar';
import { WinnerOnlyMatchPicker } from './WinnerOnlyMatchPicker';

export const GameScreenCricket: React.FC = () => {
  const { activeMatch, matchPlayerProfiles, addHit, nextPlayer, undoLastHit, rewindToPreviousTurn, endMatch, restartGame, quitGame, rotatePlayerOrder, selectWinnerOnly } = useGame();
    const [isMenuOpen, setIsMenuOpen] = useState(false);
  

  const modeLabel = useMemo(() => {
      if (!activeMatch) return '';
      return activeMatch.cricketMode === 'CutThroat' ? 'Cricket (Counter)' : 'Cricket (Basic)';
  }, [activeMatch?.cricketMode]);

  const playerMarksPerRound = useMemo(() => {
    if (!activeMatch) return {};
    const mpr: { [playerId: string]: number } = {};

    activeMatch.players.forEach(player => {
        const playerTurns = activeMatch.history.filter(turn => turn.playerId === player.playerId);
        
        if (playerTurns.length === 0) {
            mpr[player.playerId] = 0; // No turns yet, MPR is 0
            return;
        }

        // Sum of marks scored by this player.
        // Singles/doubles/triples count as 1/2/3 marks respectively.
        const totalMarks = playerTurns.reduce((sum, turn) => 
            sum + turn.hits.reduce((turnSum, hit) => turnSum + hit.multiplier, 0), 
        0);

        // Number of turns completed by this player
        const numberOfTurns = playerTurns.length;
        mpr[player.playerId] = totalMarks / numberOfTurns;
    });
    return mpr;
  }, [activeMatch]); // Recalculate when activeMatch changes

  

  if (!activeMatch) return null;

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

  // Calculate turn state to disable inputs
  const turnLimitReached = activeMatch.currentTurnHits.length >= 3;
  const isInputDisabled = turnLimitReached;

  // Win state
  if (activeMatch.isFinished) {
    const winner = matchPlayerProfiles.find(p => p.id === activeMatch.winnerId);
    // Sort players by score/rank for final display
    const rankedPlayers =
      winnerOnlyMode && activeMatch.winnerId
        ? (() => {
            const winnerPlayer = activeMatch.players.find((p) => p.playerId === activeMatch.winnerId);
            const rest = activeMatch.players.filter((p) => p.playerId !== activeMatch.winnerId);
            return winnerPlayer ? [winnerPlayer, ...rest] : activeMatch.players;
          })()
        : [...activeMatch.players].sort((a, b) => {
            // For Cricket, Standard=Highest, CutThroat=Lowest
            if (activeMatch.cricketMode !== 'CutThroat') {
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
        undoLastHit={undoLastHit}
        isTournamentMatch={!!activeMatch.tournamentId}
        winnerOnlyMode={winnerOnlyMode}
      />
    );
  }

  const cricketNumbers = [20, 19, 18, 17, 16, 15, 25]; // 25 is Bull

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

      {/* Current Turn Feedback */}
      <div className="flex flex-col items-center justify-center my-2 min-h-[24px]">
        <div className="flex gap-1.5 mb-0.5 min-h-[24px] items-center">
            {activeMatch.currentTurnHits.map((h, i) => (
                <div key={i} className="px-2 py-0.5 bg-slate-800 text-white text-xs font-bold rounded shadow-sm animate-in fade-in slide-in-from-bottom-2">
                    {h.value === 0 ? 'MISS' : (h.isBull ? (h.multiplier === 2 ? 'DB' : 'SB') : (h.multiplier === 3 ? 'T' : h.multiplier === 2 ? 'D' : '') + h.value)}
                </div>
            ))}
             {activeMatch.currentTurnHits.length === 0 && (
                <span className="text-slate-400 text-xs italic">Throw your darts...</span>
            )}
        </div>
        {turnLimitReached && !activeMatch.isFinished && (
             <div className="text-green-600 font-bold text-xs uppercase tracking-wider animate-pulse">
                 Turn Complete
             </div>
        )}
      </div>

      {/* Player scores — rows */}
      <div className="mb-3 border border-slate-200 dark:border-slate-700 rounded-lg shadow-sm overflow-x-auto bg-white dark:bg-slate-900">
        <table className="w-full min-w-[320px] text-center text-sm">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] sm:text-xs uppercase tracking-wide">
              <th className="p-1.5 sm:p-2 text-left sticky left-0 bg-slate-50 dark:bg-slate-800">Player</th>
              <th className="p-1.5 sm:p-2">Pts</th>
              {cricketNumbers.map((n) => (
                <th key={n} className="p-1 sm:p-2 font-semibold">
                  {n === 25 ? 'B' : n}
                </th>
              ))}
              <th className="p-1.5 sm:p-2">MPR</th>
            </tr>
          </thead>
          <tbody>
            {activeMatch.players.map((player, index) => {
              const profile = matchPlayerProfiles.find((p) => p.id === player.playerId);
              const isActive = activeMatch.currentTurnIndex === index;
              const mpr = playerMarksPerRound[player.playerId] || 0;
              return (
                <tr
                  key={player.playerId}
                  className={`border-t border-slate-100 dark:border-slate-800 transition-colors ${
                    isActive
                      ? 'bg-green-50 dark:bg-green-900/20'
                      : ''
                  }`}
                >
                  <td
                    className={`p-1.5 sm:p-2 text-left font-bold truncate max-w-[72px] sm:max-w-[120px] sticky left-0 ${
                      isActive
                        ? 'text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/20'
                        : 'text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900'
                    }`}
                  >
                    {isActive ? '► ' : ''}
                    {profile?.username || `Player ${index + 1}`}
                  </td>
                  <td className="p-1.5 sm:p-2 font-mono font-bold text-base sm:text-lg text-slate-900 dark:text-slate-50 tabular-nums">
                    {player.currentScore}
                  </td>
                  {cricketNumbers.map((num) => {
                    const hits = player.cricketMarks?.[num] || 0;
                    const isNumberClosed = activeMatch.players.every(
                      (p) => (p.cricketMarks?.[num] || 0) >= 3
                    );
                    return (
                      <td key={num} className="p-1">
                        <div className="relative flex items-center justify-center gap-0.5">
                          {Array.from({ length: 3 }).map((_, i) => (
                            <div
                              key={i}
                              className={`w-1.5 h-4 sm:w-2 sm:h-5 rounded-full transition-all ${
                                hits > i
                                  ? 'bg-green-500'
                                  : 'bg-slate-200 dark:bg-slate-700'
                              }`}
                            />
                          ))}
                          {isNumberClosed && (
                            <span
                              aria-hidden
                              className="pointer-events-none absolute left-1/2 top-1/2 h-[2px] w-[130%] -translate-x-1/2 -translate-y-1/2 rotate-[-28deg] rounded-full bg-orange-500"
                            />
                          )}
                        </div>
                      </td>
                    );
                  })}
                  <td className="p-1.5 sm:p-2 font-mono text-xs sm:text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                    {mpr.toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Input pad */}
      <div className="flex-1 flex flex-col min-h-0 border border-slate-200 dark:border-slate-700 rounded-lg shadow-sm overflow-hidden bg-slate-50/50 dark:bg-slate-800/50">
        <div className="p-2 border-b border-slate-200 dark:border-slate-700 flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            disabled={isInputDisabled}
            onClick={() =>
              addHit({ value: 0, multiplier: 1, isBull: false, timestamp: Date.now() })
            }
          >
            Miss
          </Button>
          {activeMatch.currentTurnHits.length > 0 ? (
            <Button variant="outline" size="sm" className="flex-1" onClick={undoLastHit}>
              <Undo2 className="mr-1.5 h-4 w-4" /> Undo
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={rewindToPreviousTurn}
              disabled={activeMatch.history.length === 0}
            >
              <SkipBack className="mr-1.5 h-4 w-4" /> Prev. Turn
            </Button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {cricketNumbers.map((num) => {
            const isNumberClosed = activeMatch.players.every(
              (p) => (p.cricketMarks?.[num] || 0) >= 3
            );
            return (
              <div
                key={num}
                className={`grid grid-cols-3 gap-1.5 ${
                  isNumberClosed ? 'opacity-50' : ''
                }`}
              >
                {([1, 2, 3] as const).map((multiplier) => {
                  if (num === 25 && multiplier === 3) {
                    return <div key={multiplier} />;
                  }
                  const isBull = num === 25;
                  const label = isBull
                    ? multiplier === 1
                      ? '25'
                      : 'BULL'
                    : `${multiplier > 1 ? (multiplier === 2 ? 'D' : 'T') : ''}${num}`;
                  const isDisabled = isInputDisabled || isNumberClosed;
                  return (
                    <button
                      key={multiplier}
                      disabled={isDisabled}
                      onClick={() =>
                        addHit({
                          value: num,
                          multiplier,
                          isBull,
                          timestamp: Date.now(),
                        })
                      }
                      className={`h-11 sm:h-12 text-sm font-semibold rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                        isInputDisabled
                          ? 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                          : isBull
                            ? multiplier === 1
                              ? 'bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300 hover:bg-green-200 dark:hover:bg-green-900/60'
                              : 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-900/60'
                            : 'bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 border border-slate-200 dark:border-slate-600 text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="p-2 border-t border-slate-200 dark:border-slate-700">
          <Button
            variant="primary"
            className={`w-full font-bold transition-all h-11 ${
              isInputDisabled && !activeMatch.isFinished
                ? 'bg-green-700 ring-4 ring-green-100 ring-offset-0 shadow-lg animate-pulse'
                : 'bg-green-600 hover:bg-green-700'
            }`}
            onClick={nextPlayer}
          >
            Next <SkipForward className="ml-1.5 h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};