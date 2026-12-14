import React from 'react';
import { PlayerScore } from '../../types';
import { CRICKET_NUMBERS } from '../../utils/scoring';

export const ScoreboardCricket: React.FC<{ players: PlayerScore[]; activeIndex: number; playerProfiles: any[] }> = ({ players, activeIndex, playerProfiles }) => {
    return (
      <div className="overflow-x-auto mb-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
        <table className="w-full text-center text-sm">
            <thead>
                <tr className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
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
                         <tr key={p.playerId} className={`border-t border-slate-100 dark:border-slate-800 ${isActive ? 'bg-green-50 dark:bg-green-900/20' : ''}`}>
                             <td className={`p-2 text-left font-bold truncate max-w-[80px] ${isActive ? 'text-green-700 dark:text-green-400' : 'text-slate-700 dark:text-slate-300'}`}>
                                 {isActive && "► "}{name}
                             </td>
                             <td className="p-2 font-mono font-bold text-lg text-green-700 dark:text-green-400">{p.currentScore}</td>
                             {CRICKET_NUMBERS.map(num => {
                                 const marks = p.cricketMarks[num] || 0;
                                 let symbol = <span className="text-slate-300 dark:text-slate-600">·</span>;
                                 if (marks === 1) symbol = <span className="text-slate-800 dark:text-slate-200">/</span>;
                                 else if (marks === 2) symbol = <span className="text-slate-800 dark:text-slate-200">X</span>;
                                 else if (marks >= 3) symbol = <span className="text-green-600 dark:text-green-400 font-bold">O</span>;
                                 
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
