import React from 'react';
import { PlayerScore } from '../types';

export const ScoreboardX01: React.FC<{ players: PlayerScore[]; activeIndex: number; playerProfiles: any[]; playerAverages: { [playerId: string]: number } }> = ({ players, activeIndex, playerProfiles, playerAverages }) => {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
      {players.map((p, idx) => {
        const isActive = idx === activeIndex;
        const name = playerProfiles.find(pl => pl.id === p.playerId)?.username || 'Unknown';
        const average = playerAverages[p.playerId] || 0;
        return (
          <div key={p.playerId} className={`relative flex flex-col items-center p-3 rounded-xl border-2 transition-all ${isActive ? 'bg-green-600 border-green-700 text-white shadow-md scale-105 z-10' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'}`}>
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