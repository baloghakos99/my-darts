import React from 'react';
import { Trophy } from 'lucide-react';
import { Button } from '../ui/Button';
import { PlayerScore } from '../../types';

interface WinnerOnlyMatchPickerProps {
  players: PlayerScore[];
  matchPlayerProfiles: any[];
  onSelectWinner: (winnerId: string) => void;
}

export const WinnerOnlyMatchPicker: React.FC<WinnerOnlyMatchPickerProps> = ({
  players,
  matchPlayerProfiles,
  onSelectWinner,
}) => {
  const getPlayerName = (id: string) =>
    matchPlayerProfiles.find((p) => p.id === id)?.username || 'Unknown';

  return (
    <div className="flex items-center justify-center flex-1 py-6">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-6 text-center space-y-4">
        <div className="flex items-center justify-center gap-3">
          <div className="w-12 h-12 bg-yellow-100 dark:bg-yellow-900/30 rounded-full flex items-center justify-center text-yellow-700 dark:text-yellow-300">
            <Trophy size={22} />
          </div>
          <div className="text-left">
            <h2 className="text-xl font-black text-slate-800 dark:text-slate-100 tracking-tight">
              Winner-only match
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Select the winner.</p>
          </div>
        </div>

        <div className="space-y-2 pt-2">
          {players.map((p, idx) => (
            <Button
              key={p.playerId}
              variant="primary"
              size="lg"
              className="w-full h-12 font-bold"
              onClick={() => onSelectWinner(p.playerId)}
            >
              #{idx + 1} {getPlayerName(p.playerId)}
            </Button>
          ))}
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
          After selection, use <span className="font-semibold">Confirm winner</span> to save.
          X01 averages are not recorded in this mode.
        </p>
      </div>
    </div>
  );
};

