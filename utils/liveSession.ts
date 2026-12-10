import { v4 as uuidv4 } from 'uuid';
import {
  BoardCalibration,
  CameraProposal,
  CameraProposalStatus,
  LiveSession,
} from '../types';

const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generatePairCode(length = 6): string {
  let code = '';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < length; i++) {
    code += PAIR_ALPHABET[bytes[i] % PAIR_ALPHABET.length];
  }
  return code;
}

export function normalizePairCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function createLiveSessionDoc(hostUid: string, matchId: string | null): LiveSession {
  const now = Date.now();
  return {
    id: uuidv4(),
    pairCode: generatePairCode(6),
    hostUid,
    cameraUid: null,
    status: 'pairing',
    matchId,
    cameraOnline: false,
    calibrated: false,
    calibration: null,
    proposal: null,
    lastAck: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function formatHitLabel(hit: {
  value: number;
  multiplier: 1 | 2 | 3;
  isBull: boolean;
}): string {
  if (hit.isBull) {
    return hit.multiplier === 2 ? 'Bull' : '25';
  }
  if (hit.value === 0) return 'Miss';
  const prefix = hit.multiplier === 3 ? 'T' : hit.multiplier === 2 ? 'D' : 'S';
  return `${prefix}${hit.value}`;
}

export function proposalToHit(proposal: CameraProposal): {
  value: number;
  multiplier: 1 | 2 | 3;
  isBull: boolean;
  timestamp: number;
} {
  return {
    value: proposal.value,
    multiplier: proposal.multiplier,
    isBull: proposal.isBull,
    timestamp: Date.now(),
  };
}

export function buildProposal(
  hit: { value: number; multiplier: 1 | 2 | 3; isBull: boolean },
  confidence: number,
  tipXY?: { x: number; y: number }
): CameraProposal {
  return {
    id: uuidv4(),
    value: hit.value,
    multiplier: hit.multiplier,
    isBull: hit.isBull,
    confidence,
    tipXY,
    createdAt: Date.now(),
    status: 'pending',
  };
}

export type AckPayload = {
  proposalId: string;
  status: CameraProposalStatus;
  at: number;
};

export function isCalibrationComplete(c: BoardCalibration | null | undefined): boolean {
  return !!c && c.outerRadius > 10 && Number.isFinite(c.cx) && Number.isFinite(c.cy);
}
