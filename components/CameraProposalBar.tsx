import React from 'react';
import { Camera, Check, Pencil, X } from 'lucide-react';
import { useLiveCamera } from '../context/LiveCameraContext';
import { useGame } from '../context/GameContext';
import { useAuth } from '../context/AuthContext';
import { formatHitLabel, proposalToHit } from '../utils/liveSession';
import { Button } from './Button';

/**
 * Host-side bar: shows pending camera proposal for accept / reject / edit.
 * Edit clears the proposal as "edited" so the user can tap the normal keypad.
 */
export const CameraProposalBar: React.FC = () => {
  const { userProfile } = useAuth();
  const { liveSession, role, resolveProposal } = useLiveCamera();
  const { addHit, activeMatch } = useGame();

  if (userProfile?.isSuperAdmin !== true) return null;
  if (role === 'camera') return null;
  if (!liveSession || liveSession.status === 'ended') return null;

  const proposal = liveSession.proposal;
  const pending = proposal?.status === 'pending' ? proposal : null;
  const cameraOnline = liveSession.cameraOnline;
  const calibrated = liveSession.calibrated;

  return (
    <div className="mb-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Camera size={14} />
          Camera scoring
          <span className="font-mono tracking-wider text-slate-700 dark:text-slate-200">
            {liveSession.pairCode}
          </span>
        </span>
        <span className="flex items-center gap-2">
          <span className={cameraOnline ? 'text-green-600' : 'text-amber-600'}>
            {cameraOnline ? 'Camera online' : 'Waiting for camera'}
          </span>
          {calibrated ? (
            <span className="text-green-600">Calibrated</span>
          ) : (
            <span className="text-slate-400">Not calibrated</span>
          )}
        </span>
      </div>

      {pending && !activeMatch?.isFinished && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-3 py-3">
          <div className="flex-1">
            <div className="text-xs uppercase tracking-wide text-slate-400 mb-0.5">Suggested hit</div>
            <div className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-50">
              {formatHitLabel(pending)}
            </div>
            <div className="text-xs text-slate-500">
              Confidence {(pending.confidence * 100).toFixed(0)}%
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                addHit(proposalToHit(pending));
                await resolveProposal('accepted');
              }}
            >
              <Check size={16} className="mr-1" /> Accept
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await resolveProposal('edited');
              }}
            >
              <Pencil size={16} className="mr-1" /> Edit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                await resolveProposal('rejected');
              }}
            >
              <X size={16} className="mr-1" /> Reject
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
