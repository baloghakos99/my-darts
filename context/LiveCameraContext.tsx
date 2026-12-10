import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from './AuthContext';
import {
  BoardCalibration,
  CameraProposal,
  CameraProposalStatus,
  LiveSession,
} from '../types';
import {
  buildProposal,
  createLiveSessionDoc,
  normalizePairCode,
} from '../utils/liveSession';

interface LiveCameraContextType {
  liveSession: LiveSession | null;
  role: 'host' | 'camera' | null;
  loading: boolean;
  error: string | null;
  createSession: (matchId: string | null) => Promise<LiveSession | null>;
  joinSession: (pairCode: string) => Promise<boolean>;
  endSession: () => Promise<void>;
  setCalibration: (calibration: BoardCalibration) => Promise<void>;
  setCameraOnline: (online: boolean) => Promise<void>;
  proposeHit: (
    hit: { value: number; multiplier: 1 | 2 | 3; isBull: boolean },
    confidence: number,
    tipXY?: { x: number; y: number }
  ) => Promise<boolean>;
  resolveProposal: (status: CameraProposalStatus) => Promise<void>;
  clearError: () => void;
}

const LiveCameraContext = createContext<LiveCameraContextType | undefined>(undefined);

const STORAGE_KEY = 'darts_live_session_id';
const ROLE_KEY = 'darts_live_session_role';

export const LiveCameraProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [sessionId, setSessionId] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY));
  const [liveSession, setLiveSession] = useState<LiveSession | null>(null);
  const [role, setRole] = useState<'host' | 'camera' | null>(() => {
    const r = localStorage.getItem(ROLE_KEY);
    return r === 'host' || r === 'camera' ? r : null;
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const roleRef = useRef<'host' | 'camera' | null>(role);
  const liveSessionRef = useRef<LiveSession | null>(null);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  useEffect(() => {
    liveSessionRef.current = liveSession;
  }, [liveSession]);

  useEffect(() => {
    if (!sessionId || !user) {
      setLiveSession(null);
      return;
    }

    const unsub = onSnapshot(
      doc(db, 'liveSessions', sessionId),
      (snap) => {
        if (!snap.exists()) {
          setLiveSession(null);
          setSessionId(null);
          setRole(null);
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem(ROLE_KEY);
          return;
        }
        const data = snap.data() as LiveSession;
        setLiveSession(data);
        // Same account may be host + camera on two devices — trust local role.
        if (!roleRef.current) {
          if (data.cameraUid === user.uid) setRole('camera');
          else if (data.hostUid === user.uid) setRole('host');
        }
      },
      (err) => {
        console.error('liveSession snapshot error', err);
        setError(err.message);
      }
    );

    return () => unsub();
  }, [sessionId, user]);

  const persistSession = useCallback((id: string, nextRole: 'host' | 'camera') => {
    setSessionId(id);
    setRole(nextRole);
    localStorage.setItem(STORAGE_KEY, id);
    localStorage.setItem(ROLE_KEY, nextRole);
  }, []);

  const createSession = useCallback(
    async (matchId: string | null) => {
      if (!user) {
        setError('Sign in required');
        return null;
      }
      setLoading(true);
      setError(null);
      try {
        const session = createLiveSessionDoc(user.uid, matchId);
        await setDoc(doc(db, 'liveSessions', session.id), session);
        persistSession(session.id, 'host');
        setLiveSession(session);
        return session;
      } catch (e: any) {
        console.error(e);
        setError(e?.message ?? 'Failed to create camera session');
        return null;
      } finally {
        setLoading(false);
      }
    },
    [user, persistSession]
  );

  const joinSession = useCallback(
    async (pairCode: string) => {
      if (!user) {
        setError('Sign in required');
        return false;
      }
      const code = normalizePairCode(pairCode);
      if (code.length < 4) {
        setError('Enter a valid pair code');
        return false;
      }
      setLoading(true);
      setError(null);
      try {
        const q = query(
          collection(db, 'liveSessions'),
          where('pairCode', '==', code),
          limit(5)
        );
        const snaps = await getDocs(q);
        const open = snaps.docs
          .map((d) => d.data() as LiveSession)
          .find((s) => s.status === 'pairing' || s.status === 'active');

        if (!open) {
          setError('No open session found for that code');
          return false;
        }

        await updateDoc(doc(db, 'liveSessions', open.id), {
          cameraUid: user.uid,
          cameraOnline: true,
          status: 'active',
          updatedAt: Date.now(),
        });
        persistSession(open.id, 'camera');
        return true;
      } catch (e: any) {
        console.error(e);
        setError(e?.message ?? 'Failed to join session');
        return false;
      } finally {
        setLoading(false);
      }
    },
    [user, persistSession]
  );

  const endSession = useCallback(async () => {
    if (!sessionId) return;
    try {
      await updateDoc(doc(db, 'liveSessions', sessionId), {
        status: 'ended',
        cameraOnline: false,
        proposal: null,
        updatedAt: Date.now(),
      });
    } catch (e) {
      console.error(e);
    } finally {
      setSessionId(null);
      setLiveSession(null);
      setRole(null);
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(ROLE_KEY);
    }
  }, [sessionId]);

  const setCalibration = useCallback(
    async (calibration: BoardCalibration) => {
      if (!sessionId) return;
      await updateDoc(doc(db, 'liveSessions', sessionId), {
        calibration,
        calibrated: true,
        updatedAt: Date.now(),
      });
    },
    [sessionId]
  );

  const setCameraOnline = useCallback(
    async (online: boolean) => {
      if (!sessionId) return;
      await updateDoc(doc(db, 'liveSessions', sessionId), {
        cameraOnline: online,
        updatedAt: Date.now(),
      });
    },
    [sessionId]
  );

  const proposeHit = useCallback(
    async (
      hit: { value: number; multiplier: 1 | 2 | 3; isBull: boolean },
      confidence: number,
      tipXY?: { x: number; y: number }
    ) => {
      const current = liveSessionRef.current;
      if (!sessionId || !current) return false;
      if (current.proposal?.status === 'pending') return false;
      const proposal = buildProposal(hit, confidence, tipXY);
      try {
        await updateDoc(doc(db, 'liveSessions', sessionId), {
          proposal,
          updatedAt: Date.now(),
        });
        return true;
      } catch (e: any) {
        console.error('proposeHit failed', e);
        setError(e?.message ?? 'Failed to send proposal (check Firestore rules)');
        return false;
      }
    },
    [sessionId]
  );

  const resolveProposal = useCallback(
    async (status: CameraProposalStatus) => {
      const current = liveSessionRef.current;
      if (!sessionId || !current?.proposal) return;
      const proposal: CameraProposal = { ...current.proposal, status };
      await updateDoc(doc(db, 'liveSessions', sessionId), {
        proposal: null,
        lastAck: {
          proposalId: proposal.id,
          status,
          at: Date.now(),
        },
        updatedAt: Date.now(),
      });
    },
    [sessionId]
  );

  const value = useMemo(
    () => ({
      liveSession,
      role,
      loading,
      error,
      createSession,
      joinSession,
      endSession,
      setCalibration,
      setCameraOnline,
      proposeHit,
      resolveProposal,
      clearError: () => setError(null),
    }),
    [
      liveSession,
      role,
      loading,
      error,
      createSession,
      joinSession,
      endSession,
      setCalibration,
      setCameraOnline,
      proposeHit,
      resolveProposal,
    ]
  );

  return <LiveCameraContext.Provider value={value}>{children}</LiveCameraContext.Provider>;
};

export const useLiveCamera = () => {
  const ctx = useContext(LiveCameraContext);
  if (!ctx) throw new Error('useLiveCamera must be used within LiveCameraProvider');
  return ctx;
};
