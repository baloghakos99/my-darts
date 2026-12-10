import React, { useState } from 'react';
import { Camera, Copy, Link2Off } from 'lucide-react';
import { useLiveCamera } from '../context/LiveCameraContext';
import { useGame } from '../context/GameContext';
import { useAuth } from '../context/AuthContext';
import { Button } from './Button';

/** Host controls to start/stop a camera companion session during a match. */
export const CameraPairPanel: React.FC = () => {
  const { userProfile } = useAuth();
  const { activeMatch } = useGame();
  const { liveSession, role, loading, createSession, endSession, error } = useLiveCamera();
  const [copied, setCopied] = useState(false);

  if (userProfile?.isSuperAdmin !== true) return null;
  if (!activeMatch || activeMatch.isFinished) return null;
  if (role === 'camera') return null;

  const isHostSession = liveSession && liveSession.status !== 'ended' && role === 'host';

  const copyCode = async () => {
    if (!liveSession) return;
    try {
      await navigator.clipboard.writeText(liveSession.pairCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
      {!isHostSession ? (
        <Button
          size="sm"
          variant="outline"
          disabled={loading}
          onClick={() => createSession(activeMatch.id)}
        >
          <Camera size={14} className="mr-1.5" />
          Enable camera scoring
        </Button>
      ) : (
        <>
          <span className="text-slate-500 dark:text-slate-400">Pair code</span>
          <button
            type="button"
            onClick={copyCode}
            className="inline-flex items-center gap-1.5 font-mono text-base font-bold tracking-widest px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-50"
            title="Copy code"
          >
            {liveSession.pairCode}
            <Copy size={14} className="opacity-60" />
          </button>
          {copied && <span className="text-xs text-green-600">Copied</span>}
          <Button size="sm" variant="ghost" onClick={() => endSession()}>
            <Link2Off size={14} className="mr-1" /> Disconnect
          </Button>
        </>
      )}
      {error && <span className="text-xs text-red-500 w-full">{error}</span>}
    </div>
  );
};
