import React from 'react';
import { Menu, RotateCcw, Shuffle, LogOut } from 'lucide-react';
import { Match } from '../../types';

interface GameHeaderProps {
  modeLabel: string;
  activeMatch: Match;
  isMenuOpen: boolean;
  setIsMenuOpen: (isOpen: boolean) => void;
  restartGame: () => void;
  rotatePlayerOrder: () => void;
  quitGame: () => void;
  turnTotal?: number;
}

export const GameHeader: React.FC<GameHeaderProps> = ({
  modeLabel, activeMatch, isMenuOpen, setIsMenuOpen, restartGame, rotatePlayerOrder, quitGame, turnTotal
}) => {
  return (
    <div className="flex items-center justify-between mb-4">
      <div className="flex items-baseline gap-2 flex-wrap">
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 font-[Roboto_Slab]">{modeLabel}</h2>
        <span className="text-sm text-slate-400 dark:text-slate-500">Round {Math.floor(activeMatch.history.length / activeMatch.players.length) + 1}</span>
        {activeMatch.isBotMatch && (
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
            Vs Bot · {activeMatch.botAvgMin ?? '?'}–{activeMatch.botAvgMax ?? '?'} avg
          </span>
        )}
      </div>
      <div className="flex gap-2 items-center">
        {turnTotal !== undefined && (
          <span className="bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-full text-xs font-mono text-slate-600 dark:text-slate-300">
            Total: {turnTotal}
          </span>
        )}
        <div className="relative">
          <button onClick={() => setIsMenuOpen(!isMenuOpen)} className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
            <Menu size={20} />
          </button>
          {isMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-slate-900 rounded-lg shadow-lg border border-slate-200 dark:border-slate-700 z-20 animate-in fade-in zoom-in-95">
              <button onClick={() => { restartGame(); setIsMenuOpen(false); }} className="w-full text-left px-4 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3"><RotateCcw size={16} /> Restart Match</button>
              <button onClick={() => { rotatePlayerOrder(); setIsMenuOpen(false); }} disabled={activeMatch.history.length > 0} className="w-full text-left px-4 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed"><Shuffle size={16} /> Rotate Start Player</button>
              <button onClick={() => { quitGame(); setIsMenuOpen(false); }} className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-3 border-t border-slate-100 dark:border-slate-700"><LogOut size={16} /> Quit Match</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};