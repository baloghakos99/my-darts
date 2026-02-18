import React, { useState } from 'react';
import { Loader2, Trophy } from 'lucide-react';
import { Button } from './Button';

interface UserProfile {
    id: string;
    username: string;
}

interface MatchFinishedScreenProps {
  winner: UserProfile | undefined;
  rankedPlayers: any;
  matchPlayerProfiles: UserProfile[];
  endMatch: (rematch?: boolean) => void | Promise<void>;
  undoLastHit: () => void;
  isTournamentMatch: boolean;
}

export const MatchFinishedScreen: React.FC<MatchFinishedScreenProps> = ({
  winner,
  rankedPlayers,
  matchPlayerProfiles,
  endMatch,
  undoLastHit,
  isTournamentMatch,
}) => {
  const [loadingAction, setLoadingAction] = useState<'rematch' | 'finish' | null>(null);
  const isLoading = loadingAction !== null;

  const handleEndMatch = async (rematch?: boolean) => {
    if (isLoading) return;
    setLoadingAction(rematch ? 'rematch' : 'finish');
    try {
      await Promise.resolve(endMatch(rematch));
    } finally {
      setLoadingAction(null);
    }
  };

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
                            <span className={`font-medium ${i === 0 ? 'text-green-600 font-bold' : 'text-slate-700'}`}>{pName}</span>
                        </div>
                        <span className="font-mono font-bold text-slate-800">{p.currentScore}</span>
                    </div>
                );
            })}
        </div>
        <div className="flex flex-col gap-3 w-full max-w-xs">
            {!isTournamentMatch && (
              <Button size="lg" onClick={() => handleEndMatch(true)} disabled={isLoading} className="w-full shadow-lg shadow-green-200">
                {loadingAction === 'rematch' ? <span className="inline-flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" />Loading…</span> : 'Rematch'}
              </Button>
            )}
            <Button size="lg" variant="outline" onClick={() => handleEndMatch()} disabled={isLoading} className="w-full">
              {loadingAction === 'finish' ? <span className="inline-flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" />Loading…</span> : 'Finish Match'}
            </Button>
            <Button size="lg" variant="ghost" onClick={undoLastHit} disabled={isLoading} className="w-full text-slate-600">Go Back & Edit</Button>
        </div>
    </div>
  );
};