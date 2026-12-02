import React, { createContext, useContext, useEffect, useState } from 'react';
import { v4 as uuidv4 } from 'uuid'; 
import { GameMode, Hit, Match, MatchSummary, PlayerScore, Tournament, TournamentMatch, Turn, CheckoutMode, CricketMode, TournamentFormat, TournamentStage, Session } from '../types'; // Make sure Turn in types.ts includes turnStartPlayers
import { useAuth } from './AuthContext'; // Import useAuth
import { calculateX01Remaining, checkX01Bust, processCricketHit, CRICKET_NUMBERS } from '../utils/scoring';
import { isEligibleWinStreakMatch, isGuestPlayerId } from '../utils/winStreak';
import { generateBotVisitHit } from '../utils/botPlay';
import {
  applyStandingOrderOverride,
  assignCompetitionPlaces,
  compareLeagueStandings,
  compareRecordOnly,
  findAdvancementCircularTies,
} from '../utils/leagueStandings';
import { isBotPlayerId } from '../types';

// Firebase Imports
import { db } from '../firebase';
import { 
  collection, 
  addDoc, 
  deleteDoc, 
  doc, 
  onSnapshot, 
  query, 
  orderBy,
  where,
  limit,
  getDoc,
  getDocs,
  updateDoc,
  setDoc,
  arrayUnion,
} from 'firebase/firestore';

interface GameContextType {
  
  activeMatch: Match | null;
  activeTournament: Tournament | null;
  tournamentHistory: Tournament[];
  activeSession: Session | null;
  sessionHistory: Session[];
  
  startMatch: (
    players: any[],
    mode: GameMode,
    checkoutMode: CheckoutMode,
    cricketMode: CricketMode,
    winnerOnly: boolean,
    botOptions?: { isBotMatch: boolean; botAvgMin: number; botAvgMax: number }
  ) => void;
  playBotTurn: () => void;
  createTournament: (
    players: any[],
    mode: GameMode,
    checkoutMode: CheckoutMode,
    cricketMode: CricketMode,
    format?: TournamentFormat,
    cupConfig?: { groupCount: number; playersPerGroup: number; advancingPerGroup: number },
    winnerOnly?: boolean
  ) => void;
  startTournamentMatch: (matchId: string) => void;
  finishAndSaveTournament: () => void;
  saveStandingOrderOverride: (orderedPlayerIds: string[]) => Promise<void>;
  generateTiebreakerMatches: (
    playerIds: string[],
    meta?: { groupId?: string }
  ) => void;
  startCupKnockoutStage: () => void;
  switchTournamentMatchWinner: (tournamentMatchId: string, newWinnerId: string) => void;
  quitTournament: () => void;

  createSession: (players: { id: string; username?: string; email?: string }[]) => Promise<boolean>;
  finishSession: (sessionId?: string) => Promise<void>;
  
  addHit: (hit: Hit) => void;
  undoLastHit: () => void;
  selectWinnerOnly: (winnerId: string) => void;
  nextPlayer: () => void;
  rewindToPreviousTurn: () => void;
  restartGame: () => void;
  quitGame: () => void;
  rotatePlayerOrder: () => void;
  
  matchHistory: MatchSummary[];
  endMatch: () => void;
  rematchReversed: () => void;
  resumeMatch: () => void;
  
  exportData: () => string;

  // New state to hold profiles for the current match
  matchPlayerProfiles: any[];

  setView: (view: 'setup' | 'game' | 'stats' | 'tournament' | 'profile' | 'friends' | 'settings' | 'friendStats' | 'admin') => void;

  // Persistent setup state
  setupPlayers: any[];
  setSetupPlayers: React.Dispatch<React.SetStateAction<any[]>>;
  setupMode: GameMode;
  setSetupMode: (mode: GameMode) => void;
  setupCheckoutMode: CheckoutMode;
  setSetupCheckoutMode: (mode: CheckoutMode) => void;
  setupCricketMode: CricketMode;
  setSetupCricketMode: (mode: CricketMode) => void;
  setupIsTournament: boolean;
  setSetupIsTournament: (v: boolean) => void;

  setupWinnerOnly: boolean;
  setSetupWinnerOnly: React.Dispatch<React.SetStateAction<boolean>>;

  setupTournamentFormat: TournamentFormat;
  setSetupTournamentFormat: (format: TournamentFormat) => void;
  setupCupGroupCount: number;
  setSetupCupGroupCount: React.Dispatch<React.SetStateAction<number>>;
  setupCupPlayersPerGroup: number;
  setSetupCupPlayersPerGroup: React.Dispatch<React.SetStateAction<number>>;
  setupCupAdvancingPerGroup: number;
  setSetupCupAdvancingPerGroup: React.Dispatch<React.SetStateAction<number>>;
}

const GameContext = createContext<GameContextType | undefined>(undefined);

const generateId = () => Math.random().toString(36).substr(2, 9);

export const GameProvider: React.FC<{ children: React.ReactNode, setView: (view: any) => void }> = ({ children, setView }) => {
  
  // --- State ---
  const [matchHistory, setMatchHistory] = useState<MatchSummary[]>([]);
  const [tournamentHistory, setTournamentHistory] = useState<Tournament[]>([]);
  const [sessionHistory, setSessionHistory] = useState<Session[]>([]);

  // Active game state remains Local (for performance/latency) until finished
  const [activeMatch, setActiveMatch] = useState<Match | null>(() => {
    const saved = localStorage.getItem('darts_active_match');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (!parsed.turnStartPlayers && parsed.players) {
          parsed.turnStartPlayers = JSON.parse(JSON.stringify(parsed.players));
        }
        return parsed;
      } catch (e) {
        return null;
      }
    }
    return null;
  });

  const { user } = useAuth(); // Get current user from AuthContext

  const [activeTournamentId, setActiveTournamentId] = useState<string | null>(null);
  const [activeTournament, setActiveTournament] = useState<Tournament | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<Session | null>(null);

  const [matchPlayerProfiles, setMatchPlayerProfiles] = useState<any[]>([]);

  // Persistent setup state (survives view navigation)
  const [setupPlayers, setSetupPlayers] = useState<any[]>([]);
  const [setupMode, setSetupMode] = useState<GameMode>(GameMode.X01_301);
  const [setupCheckoutMode, setSetupCheckoutMode] = useState<CheckoutMode>('Double');
  const [setupCricketMode, setSetupCricketMode] = useState<CricketMode>('CutThroat');
  const [setupIsTournament, setSetupIsTournament] = useState(false);
  const [setupWinnerOnly, setSetupWinnerOnly] = useState<boolean>(false);
  const [setupTournamentFormat, setSetupTournamentFormat] = useState<TournamentFormat>('league');
  const [setupCupGroupCount, setSetupCupGroupCount] = useState<number>(2);
  const [setupCupPlayersPerGroup, setSetupCupPlayersPerGroup] = useState<number>(2);
  const [setupCupAdvancingPerGroup, setSetupCupAdvancingPerGroup] = useState<number>(2);

  // --- Firebase Listeners (Real-time Sync) ---

  // Fetch player profiles for the active match
  useEffect(() => {
    const fetchProfiles = async () => {
      if (!activeMatch) {
        setMatchPlayerProfiles([]);
        return;
      }
      const playerIds = activeMatch.players.map(p => p.playerId);
      const promises = playerIds.map(id => {
        // Guest / bot players are not in the users collection
        if (id.startsWith('guest_') || isBotPlayerId(id)) {
          return Promise.resolve(null);
        }
        return getDoc(doc(db, 'users', id));
      });
      const snaps = await Promise.all(promises);
      const profiles = snaps
        .map((s, index) => {
          if (s === null) {
            const localPlayer = activeMatch.players.find(p => p.playerId === playerIds[index]) as any;
            const isBot = isBotPlayerId(playerIds[index]);
            return {
              id: playerIds[index],
              username: localPlayer?.username || (isBot ? 'Bot' : 'Guest'),
              isGuest: true,
              isBot,
            };
          }
          if (s.exists()) return { id: s.id, ...s.data() };
          return null;
        }).filter(Boolean);
      setMatchPlayerProfiles(profiles);
    };
    fetchProfiles();
  }, [activeMatch]);

  // Sync Match History
  useEffect(() => {
    // Order by date descending (newest first)
    const q = query(collection(db, 'matches'), orderBy('date', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const mList: MatchSummary[] = [];
      snapshot.forEach((doc) => {
        mList.push({ ...doc.data(), id: doc.id } as MatchSummary);
      });
      setMatchHistory(mList);
    }, (err) => {
      console.error('Matches snapshot error:', err);
      if (err && err.code === 'permission-denied') {
        setMatchHistory([]);
      }
    });
    return () => unsubscribe();
  }, []);

  // Sync Tournament History
  useEffect(() => {
    const q = query(collection(db, 'tournaments'), orderBy('dateCreated', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const tList: Tournament[] = [];
      snapshot.forEach((doc) => {
        tList.push({ ...doc.data(), id: doc.id } as Tournament);
      });
      setTournamentHistory(tList);
    }, (err) => {
      console.error('Tournaments snapshot error:', err);
      if (err && err.code === 'permission-denied') {
        setTournamentHistory([]);
      }
    });
    return () => unsubscribe();
  }, []);

  // Sync Session History
  useEffect(() => {
    const q = query(collection(db, 'sessions'), orderBy('dateCreated', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const sList: Session[] = [];
      snapshot.forEach((docSnap) => {
        sList.push({ ...docSnap.data(), id: docSnap.id } as Session);
      });
      setSessionHistory(sList);
    }, (err) => {
      console.error('Sessions snapshot error:', err);
      if (err && err.code === 'permission-denied') {
        setSessionHistory([]);
      }
    });
    return () => unsubscribe();
  }, []);

  // --- Local Persistence for Active Games ---
  useEffect(() => {
    if (activeMatch) localStorage.setItem('darts_active_match', JSON.stringify(activeMatch));
    else localStorage.removeItem('darts_active_match');
  }, [activeMatch]);

  // NEW: Effect to load activeTournamentId from localStorage or Firestore
  useEffect(() => {
    const loadActiveTournamentId = async () => {
      if (!user) {
        setActiveTournamentId(null);
        localStorage.removeItem('darts_active_tournament_id');
        return;
      }

      // 1. First, try to load from localStorage
      const savedId = localStorage.getItem('darts_active_tournament_id');
      if (savedId) {
        const docRef = doc(db, 'tournaments', savedId);
        const docSnap = await getDoc(docRef);
        // Validate if this tournament still exists, is active, and user is a participant
        if (docSnap.exists() && docSnap.data()?.playerIds?.includes(user.uid) && docSnap.data()?.status === 'active') {
          setActiveTournamentId(savedId);
          return; // Found a valid active tournament from localStorage
        } else {
          // If saved tournament is invalid or finished, clear it
          localStorage.removeItem('darts_active_tournament_id');
        }
      }

      // 2. If no valid saved ID, query Firestore for the latest active tournament for the user
      // This query was causing an index error. We will fetch all active tournaments for the user
      // and sort/filter on the client to avoid needing a complex composite index.
      const q = query(
        collection(db, 'tournaments'),
        where('playerIds', 'array-contains', user.uid),
        where('status', '==', 'active')
      );
      const querySnapshot = await getDocs(q);
      if (!querySnapshot.empty) {
        // Sort by date descending on the client
        const tournaments = querySnapshot.docs.map(doc => ({ id: doc.id, dateCreated: doc.data().dateCreated, ...doc.data() }));
        tournaments.sort((a, b) => new Date(b.dateCreated).getTime() - new Date(a.dateCreated).getTime());
        
        const latestTournamentId = tournaments[0].id;
        setActiveTournamentId(latestTournamentId); // Set the ID of the most recent one
        localStorage.setItem('darts_active_tournament_id', latestTournamentId); // Persist this found ID
      } else {
        setActiveTournamentId(null); // No active tournament found for user
        localStorage.removeItem('darts_active_tournament_id'); // Ensure no stale ID
      }
    };

    loadActiveTournamentId();
  }, [user]); // Rerun when user changes (login/logout)

  // NEW: Firestore listener for the active tournament
  useEffect(() => {
    if (activeTournamentId) {
      const unsubscribe = onSnapshot(doc(db, 'tournaments', activeTournamentId), (docSnap) => {
        if (docSnap.exists()) {
          setActiveTournament({ id: docSnap.id, ...docSnap.data() } as Tournament);
        } else {
          // If the document no longer exists (e.g., deleted), clear active tournament
          setActiveTournament(null);
          setActiveTournamentId(null); // Also clear the ID from local storage
        }
      }, (err) => {
        console.error('Active tournament snapshot error:', err);
        // Handle error, maybe clear active tournament if permission denied or other issues
        setActiveTournament(null);
        setActiveTournamentId(null);
      });
      return () => unsubscribe();
    } else {
      setActiveTournament(null); // No active tournament ID, so clear active tournament state
    }
  }, [activeTournamentId]);

  // NEW: Persist only the activeTournamentId, not the full object. This effect now depends on activeTournamentId state.
  useEffect(() => {
    if (activeTournamentId) localStorage.setItem('darts_active_tournament_id', activeTournamentId);
    else localStorage.removeItem('darts_active_tournament_id');
  }, [activeTournamentId]);

  // Load active session id (mirrors tournament pattern)
  useEffect(() => {
    const loadActiveSessionId = async () => {
      if (!user) {
        setActiveSessionId(null);
        localStorage.removeItem('darts_active_session_id');
        return;
      }

      const savedId = localStorage.getItem('darts_active_session_id');
      if (savedId) {
        const docSnap = await getDoc(doc(db, 'sessions', savedId));
        if (
          docSnap.exists() &&
          docSnap.data()?.playerIds?.includes(user.uid) &&
          docSnap.data()?.status === 'active'
        ) {
          setActiveSessionId(savedId);
          return;
        }
        localStorage.removeItem('darts_active_session_id');
      }

      const q = query(
        collection(db, 'sessions'),
        where('playerIds', 'array-contains', user.uid),
        where('status', '==', 'active')
      );
      const querySnapshot = await getDocs(q);
      if (!querySnapshot.empty) {
        const sessions = querySnapshot.docs.map((d) => ({
          id: d.id,
          dateCreated: d.data().dateCreated as string,
        }));
        sessions.sort(
          (a, b) => new Date(b.dateCreated).getTime() - new Date(a.dateCreated).getTime()
        );
        setActiveSessionId(sessions[0].id);
        localStorage.setItem('darts_active_session_id', sessions[0].id);
      } else {
        setActiveSessionId(null);
        localStorage.removeItem('darts_active_session_id');
      }
    };

    loadActiveSessionId();
  }, [user]);

  useEffect(() => {
    if (activeSessionId) {
      const unsubscribe = onSnapshot(doc(db, 'sessions', activeSessionId), (docSnap) => {
        if (docSnap.exists()) {
          const session = { id: docSnap.id, ...docSnap.data() } as Session;
          setActiveSession(session);
          if (session.status !== 'active') {
            setActiveSessionId(null);
          }
        } else {
          setActiveSession(null);
          setActiveSessionId(null);
        }
      }, (err) => {
        console.error('Active session snapshot error:', err);
        setActiveSession(null);
        setActiveSessionId(null);
      });
      return () => unsubscribe();
    }
    setActiveSession(null);
  }, [activeSessionId]);

  useEffect(() => {
    if (activeSessionId) localStorage.setItem('darts_active_session_id', activeSessionId);
    else localStorage.removeItem('darts_active_session_id');
  }, [activeSessionId]);

  // --- Actions ---

  // --- Game Logic (Matches) ---

  const resolveSessionIdForMatch = (
    players: any[],
    winnerOnly: boolean,
    botOptions?: { isBotMatch: boolean; botAvgMin: number; botAvgMax: number }
  ): string | undefined => {
    if (!activeSession || activeSession.status !== 'active') return undefined;
    if (winnerOnly) return undefined;
    if (botOptions?.isBotMatch) return undefined;

    const playerIds = players.map((p) => p.id as string);
    if (playerIds.some((id) => isGuestPlayerId(id) || isBotPlayerId(id))) return undefined;
    if (playerIds.length < 2) return undefined;
    if (!playerIds.every((id) => activeSession.playerIds.includes(id))) return undefined;

    return activeSession.id;
  };

  const startMatch = (
    players: any[],
    mode: GameMode,
    checkoutMode: CheckoutMode,
    cricketMode: CricketMode,
    winnerOnly: boolean,
    botOptions?: { isBotMatch: boolean; botAvgMin: number; botAvgMax: number }
  ) => {
    // Player profiles will be fetched by the useEffect hook.
    // We just need the IDs to create the match structure.
    const initialScore = mode === GameMode.CRICKET ? 0 : parseInt(mode, 10);

    const matchPlayers: PlayerScore[] = players.map((p) => ({
      playerId: p.id,
      username: p.username, // Carry over the username for guests/bots
      currentScore: initialScore,
      cricketMarks: {},
      initialScore: initialScore,
    }));

    const sessionId = resolveSessionIdForMatch(players, winnerOnly, botOptions);

    const newMatch: Match = {
      id: generateId(),
      date: new Date().toISOString(),
      mode,
      checkoutMode,
      cricketMode,
      players: matchPlayers,
      turnStartPlayers: JSON.parse(JSON.stringify(matchPlayers)),
      currentTurnIndex: 0,
      history: [],
      currentTurnHits: [],
      winnerId: null,
      isFinished: false,
      winnerOnly: !!winnerOnly,
      ...(botOptions?.isBotMatch
        ? {
            isBotMatch: true,
            botAvgMin: botOptions.botAvgMin,
            botAvgMax: botOptions.botAvgMax,
          }
        : {}),
      ...(sessionId ? { sessionId } : {}),
    };

    setActiveMatch(newMatch);
    if (activeTournament?.id) {
      setActiveTournamentId(activeTournament.id);
    }
  };

  const rematchReversed = () => {
    if (!activeMatch) return;
    const playerIds = activeMatch.players
      .map((p) => ({ id: p.playerId, username: (p as any).username }))
      .reverse();
    const mode = activeMatch.mode;
    const checkoutMode = activeMatch.checkoutMode;
    const cricketMode = activeMatch.cricketMode;
    const botOptions = activeMatch.isBotMatch
      ? {
          isBotMatch: true,
          botAvgMin: activeMatch.botAvgMin ?? 40,
          botAvgMax: activeMatch.botAvgMax ?? 45,
        }
      : undefined;

    startMatch(
      playerIds,
      mode,
      checkoutMode!,
      cricketMode!,
      !!activeMatch.winnerOnly,
      botOptions
    );
  };

  const selectWinnerOnly = (winnerId: string) => {
    if (!activeMatch) return;
    if (!activeMatch.winnerOnly) return;

    setActiveMatch((prev) => {
      if (!prev) return prev;
      if (!prev.winnerOnly) return prev;

      const isParticipant = prev.players.some((p) => p.playerId === winnerId);
      if (!isParticipant) return prev;

      return {
        ...prev,
        winnerId,
        isFinished: true, // Confirming (endMatch) happens from MatchFinishedScreen
        // Ensure we never record turns in winner-only mode.
        history: [],
        currentTurnHits: [],
      };
    });
  };

  const restartGame = () => {
    if (!activeMatch) return;
    if (window.confirm('Are you sure you want to restart this match?')) {
        setActiveMatch(prevMatch => {
            if (!prevMatch) {
              return null
            };
            const initialPlayers = prevMatch.players.map(p => ({
                ...p,
                currentScore: p.initialScore,
                cricketMarks: {},
            }));

            return {
                ...prevMatch,
                players: initialPlayers,
                turnStartPlayers: JSON.parse(JSON.stringify(initialPlayers)),
                currentTurnIndex: 0,
                history: [],
                currentTurnHits: [],
                winnerId: null,
                isFinished: false,
            };
        });
    }
  };

  const rotatePlayerOrder = () => {
    if (!activeMatch || activeMatch.history.length > 0) return;
    setActiveMatch(prev => {
        if (!prev) return null;
        const newPlayers = [...prev.players.slice(1), prev.players[0]];
        const newTurnStartPlayers = [...prev.turnStartPlayers.slice(1), prev.turnStartPlayers[0]];
        return { ...prev, players: newPlayers, turnStartPlayers: newTurnStartPlayers };
    });
  };

  const isPowerOfTwo = (n: number) => n > 0 && (n & (n - 1)) === 0;

  // --- Game Logic (Tournaments) ---

  const createTournament = async (
    players: any[],
    mode: GameMode,
    checkoutMode: CheckoutMode,
    cricketMode: CricketMode,
    format?: TournamentFormat,
    cupConfig?: { groupCount: number; playersPerGroup: number; advancingPerGroup: number },
    winnerOnly?: boolean
  ) => {
    if (activeSession?.status === 'active') {
      window.alert('You are in an active session. Finish the session before starting a tournament.');
      return;
    }

    const playerIds = players.map((p) => p.id);
    const participants = players.map((p) => ({ id: p.id, name: p.username || p.email }));

    const resolvedFormat: TournamentFormat = format ?? setupTournamentFormat ?? 'league';

    let matches: TournamentMatch[] = [];
    let tournamentFormat: TournamentFormat | undefined = undefined;
    let tournamentStage: TournamentStage | undefined = undefined;
    let tournamentCupConfig: Tournament['cupConfig'] | undefined = undefined;
    let tournamentGroups: Tournament['groups'] | undefined = undefined;

    if (resolvedFormat === 'cup') {
      const totalPlayers = players.length;
      if (totalPlayers < 2) {
        console.error('Cup tournaments require at least 2 players.');
        return;
      }

      const groupCount =
        cupConfig?.groupCount ??
        (setupCupGroupCount > 0 ? Math.min(setupCupGroupCount, totalPlayers) : 2);
      const advancingPerGroup =
        cupConfig?.advancingPerGroup ?? (setupCupAdvancingPerGroup > 0 ? setupCupAdvancingPerGroup : 1);

      const totalAdvancers = groupCount * advancingPerGroup;
      if (!isPowerOfTwo(totalAdvancers)) {
        console.error(
          'Invalid cup configuration: total advancing players (groups * advancingPerGroup) must be a power of two.'
        );
        return;
      }

      // Use caller order as seeding (setup ranks by form; user may reorder), then deal top→bottom
      const groups: { id: string; name: string; playerIds: string[] }[] = Array.from(
        { length: groupCount },
        (_, index) => ({
          id: `group_${index + 1}`,
          name: `Group ${String.fromCharCode(65 + index)}`,
          playerIds: [],
        })
      );

      players.forEach((p, index) => {
        const groupIndex = index % groupCount;
        groups[groupIndex].playerIds.push(p.id);
      });

      const inferredPlayersPerGroup = Math.ceil(totalPlayers / groupCount);

      const groupMatches: TournamentMatch[] = [];
      groups.forEach((group) => {
        const ids = group.playerIds;
        for (let i = 0; i < ids.length; i++) {
          for (let j = i + 1; j < ids.length; j++) {
            groupMatches.push({
              id: generateId(),
              player1Id: ids[i],
              player2Id: ids[j],
              status: 'pending',
              winnerId: null,
              stage: 'group',
              groupId: group.id,
              round: 0,
            });
          }
        }
      });

      matches = groupMatches;
      tournamentFormat = 'cup';
      tournamentStage = 'groups';
      tournamentCupConfig = {
        groupCount,
        playersPerGroup: cupConfig?.playersPerGroup ?? inferredPlayersPerGroup,
        advancingPerGroup,
      };
      tournamentGroups = groups;
    } else {
      const leagueMatches: TournamentMatch[] = [];
      for (let i = 0; i < playerIds.length; i++) {
        for (let j = i + 1; j < playerIds.length; j++) {
          leagueMatches.push({
            id: generateId(),
            player1Id: playerIds[i],
            player2Id: playerIds[j],
            status: 'pending',
            winnerId: null,
            stage: 'league',
          });
        }
      }
      matches = leagueMatches;
      tournamentFormat = 'league';
      tournamentStage = 'league';
      tournamentCupConfig = undefined;
    }

    const newTournament: Tournament = {
      id: generateId(),
      dateCreated: new Date().toISOString(),
      status: 'active',
      mode,
      checkoutMode,
      cricketMode,
      playerIds,
      participants,
      matches,
      format: tournamentFormat,
      stage: tournamentStage,
      winnerOnly: !!winnerOnly,
      ...(tournamentCupConfig ? { cupConfig: tournamentCupConfig } : {}),
      ...(tournamentGroups ? { groups: tournamentGroups } : {}),
    };

    try {
      await setDoc(doc(db, 'tournaments', newTournament.id), newTournament);
    } catch (e) {
      console.error("Error creating tournament:", e);
    }

    // Set tournament data immediately so TournamentScreen can render before the
    // Firestore snapshot listener catches up (avoids blank screen / hooks crash).
    setActiveTournament(newTournament);
    setActiveTournamentId(newTournament.id);
    setActiveMatch(null);
    setView('tournament');
  };

  const saveStandingOrderOverride = async (orderedPlayerIds: string[]) => {
    if (!activeTournament || orderedPlayerIds.length < 2) return;
    try {
      // Merge with any existing override (e.g. another cup group's manual order)
      const prev = activeTournament.standingOrderOverride ?? [];
      const newSet = new Set(orderedPlayerIds);
      const kept = prev.filter((id) => !newSet.has(id));
      const merged = [...kept, ...orderedPlayerIds];
      await updateDoc(doc(db, 'tournaments', activeTournament.id), {
        standingOrderOverride: merged,
      });
    } catch (e) {
      console.error('Error saving standing order override:', e);
    }
  };

  const generateTiebreakerMatches = async (
    playerIds: string[],
    meta?: { groupId?: string }
  ) => {
    if (!activeTournament || playerIds.length < 2) return;

    const newMatches: TournamentMatch[] = [];
    // Generate a new round-robin set of matches for the tied players.
    for (let i = 0; i < playerIds.length; i++) {
      for (let j = i + 1; j < playerIds.length; j++) {
        newMatches.push({
          id: uuidv4(),
          player1Id: playerIds[i],
          player2Id: playerIds[j],
          status: 'pending',
          winnerId: null,
          ...(meta?.groupId
            ? { stage: 'group' as const, groupId: meta.groupId, round: 0 }
            : {}),
        });
      }
    }

    if (newMatches.length > 0) {
      try {
        const updatedMatches = [...activeTournament.matches, ...newMatches];
        // Drop any manual order covering these players — playoff results should decide.
        const tiedSet = new Set(playerIds);
        const prevOverride = activeTournament.standingOrderOverride ?? [];
        const nextOverride = prevOverride.filter((id) => !tiedSet.has(id));
        await updateDoc(doc(db, 'tournaments', activeTournament.id), {
          matches: updatedMatches,
          ...(prevOverride.length !== nextOverride.length
            ? { standingOrderOverride: nextOverride }
            : {}),
        });
      } catch (e) {
        console.error("Error generating tiebreaker matches:", e);
      }
    }
  };

  const startCupKnockoutStage = async () => {
    if (!activeTournament) return;

    const format: TournamentFormat = activeTournament.format ?? 'league';
    const currentStage: TournamentStage =
      activeTournament.stage ?? (format === 'cup' ? 'groups' : 'league');

    if (format !== 'cup' || currentStage !== 'groups') return;

    const groups = activeTournament.groups;
    const cupConfig = activeTournament.cupConfig;
    if (!groups || !cupConfig) return;

    const allMatches = activeTournament.matches ?? [];
    const groupMatches = allMatches.filter(
      (m) => (m.stage ?? 'group') === 'group'
    );

    const hasUnfinishedGroupMatch = groupMatches.some(
      (m) => m.status !== 'finished'
    );
    if (hasUnfinishedGroupMatch) {
      window.alert('Finish all group matches before starting the knockout stage.');
      return;
    }

    const override = activeTournament.standingOrderOverride ?? [];
    const advancers: string[] = [];

    for (const group of groups) {
      const playerIds = group.playerIds;
      const finishedMatches = groupMatches.filter(
        (m) => m.groupId === group.id && m.status === 'finished'
      );

      const perPlayerSorted = playerIds
        .map((pid) => {
          const wins = finishedMatches.filter((m) => m.winnerId === pid).length;
          const matchesPlayed = finishedMatches.filter(
            (m) =>
              (m.player1Id === pid || m.player2Id === pid) &&
              m.status === 'finished'
          ).length;
          return {
            playerId: pid,
            wins,
            matchesPlayed,
            tournamentAvg12: null as number | null,
          };
        })
        .sort((a, b) => compareLeagueStandings(a, b, finishedMatches));

      const unresolved = findAdvancementCircularTies(
        perPlayerSorted,
        finishedMatches,
        cupConfig.advancingPerGroup
      ).filter(
        (tie) => !tie.playerIds.every((id) => override.includes(id))
      );

      if (unresolved.length > 0) {
        window.alert(
          `Resolve the circular head-to-head tie in ${group.name} (playoff matches or manual order) before generating the knockout bracket.`
        );
        return;
      }

      const ordered = override.length
        ? applyStandingOrderOverride(perPlayerSorted, override)
        : perPlayerSorted;

      const toTake = Math.min(cupConfig.advancingPerGroup, ordered.length);
      advancers.push(...ordered.slice(0, toTake).map((p) => p.playerId));
    }

    const totalAdvancers = advancers.length;
    if (!isPowerOfTwo(totalAdvancers) || totalAdvancers < 2) {
      window.alert(
        'Cup configuration does not produce a valid knockout bracket. Total advancing players must be a power of two.'
      );
      return;
    }

    const seeds = [...advancers];
    const pairs: { p1: string; p2: string }[] = [];
    const half = totalAdvancers / 2;
    for (let i = 0; i < half; i++) {
      pairs.push({
        p1: seeds[i],
        p2: seeds[totalAdvancers - 1 - i],
      });
    }

    const isFinalRound = totalAdvancers === 2;
    const roundNumber = 1;

    const knockoutMatches: TournamentMatch[] = pairs.map((pair) => ({
      id: generateId(),
      player1Id: pair.p1,
      player2Id: pair.p2,
      status: 'pending',
      winnerId: null,
      stage: isFinalRound ? 'final' : 'knockout',
      round: roundNumber,
    }));

    const updatedMatches = [...allMatches, ...knockoutMatches];

    try {
      await updateDoc(doc(db, 'tournaments', activeTournament.id), {
        matches: updatedMatches,
        stage: 'knockout',
      });
    } catch (e) {
      console.error('Error starting cup knockout stage:', e);
    }
  };

  const switchTournamentMatchWinner = async (tournamentMatchId: string, newWinnerId: string) => {
    if (!activeTournament) return;

    const tMatch = activeTournament.matches.find(m => m.id === tournamentMatchId);
    if (!tMatch || tMatch.status !== 'finished') return;

    // Verify newWinnerId is one of the players in this match
    if (newWinnerId !== tMatch.player1Id && newWinnerId !== tMatch.player2Id) return;

    // Update the tournament's matches array
    const updatedMatches = activeTournament.matches.map(m => {
      if (m.id === tournamentMatchId) {
        return { ...m, winnerId: newWinnerId };
      }
      return m;
    });

    try {
      // Update tournament document
      await updateDoc(doc(db, 'tournaments', activeTournament.id), { matches: updatedMatches });

      // Also update the corresponding MatchSummary in the matches collection
      const matchSummaryQuery = query(
        collection(db, 'matches'),
        where('tournamentId', '==', activeTournament.id),
        where('tournamentMatchId', '==', tournamentMatchId),
        limit(1)
      );
      const matchSnapshots = await getDocs(matchSummaryQuery);
      if (!matchSnapshots.empty) {
        const matchDoc = matchSnapshots.docs[0];
        const matchData = matchDoc.data();
        const newWinnerName = activeTournament.participants?.find(p => p.id === newWinnerId)?.name || 'Unknown';
        await updateDoc(doc(db, 'matches', matchDoc.id), {
          winnerId: newWinnerId,
          winnerName: newWinnerName,
        });
      }
    } catch (e) {
      console.error("Error switching tournament match winner:", e);
    }
  };

  const startTournamentMatch = (matchId: string) => {
    if (!activeTournament) return;
    
    const tMatch = activeTournament.matches.find(m => m.id === matchId);
    if (!tMatch) return;

    const playerIds = [tMatch.player1Id, tMatch.player2Id];
    const mode = activeTournament.mode;
    const checkoutMode = activeTournament.checkoutMode || 'Any';
    const cricketMode = activeTournament.cricketMode || 'Standard';
    
    const initialScore = mode === GameMode.CRICKET ? 0 : parseInt(mode, 10);

    const matchPlayers: PlayerScore[] = playerIds.map((pId) => ({
      playerId: pId,
      // Look up the name from the participants list saved on the tournament object.
      username: activeTournament.participants?.find(p => p.id === pId)?.name,
      currentScore: initialScore,
      cricketMarks: {},
      initialScore: initialScore,
    }));

    // Tag with active session when both players are on the session roster
    // (same eligibility as freeform; winner-only tournaments still count).
    const sessionId = resolveSessionIdForMatch(
      playerIds.filter(Boolean).map((id) => ({ id })),
      false
    );

    const newMatch: Match = {
      id: generateId(),
      date: new Date().toISOString(),
      mode,
      checkoutMode,
      cricketMode,
      players: matchPlayers,
      turnStartPlayers: JSON.parse(JSON.stringify(matchPlayers)),
      currentTurnIndex: 0,
      history: [],
      currentTurnHits: [],
      winnerId: null,
      isFinished: false,
      winnerOnly: !!activeTournament.winnerOnly,
      
      tournamentId: activeTournament.id,
      tournamentMatchId: tMatch.id,
      ...(sessionId ? { sessionId } : {}),
    };

    setActiveMatch(newMatch);
    setActiveTournamentId(activeTournament.id); // NEW: Ensure activeTournamentId is set
  };

  const finishAndSaveTournament = async () => {
    if (activeTournament) {
        const isX01Tournament =
          activeTournament.mode === GameMode.X01_301 ||
          activeTournament.mode === GameMode.X01_501;

        const tournamentSummaries = isX01Tournament
          ? matchHistory.filter(
              (m) =>
                m.tournamentId === activeTournament.id &&
                m.mode !== GameMode.CRICKET &&
                m.history
            )
          : [];

        const finalStats = activeTournament.playerIds
          .map((pid) => {
            const wins = activeTournament.matches.filter(
              (m) => m.winnerId === pid
            ).length;
            const matchesPlayed = activeTournament.matches.filter(
              (m) =>
                (m.player1Id === pid || m.player2Id === pid) &&
                m.status === 'finished'
            ).length;
            const participant = activeTournament.participants?.find(
              (p) => p.id === pid
            );

            let tournamentAvg9: number | null = null;
            let tournamentAvg12: number | null = null;

            if (isX01Tournament && tournamentSummaries.length > 0) {
              const summariesForPlayer = tournamentSummaries.filter((s) =>
                s.playerIds.includes(pid)
              );

              let sum9 = 0;
              let count9 = 0;
              let sum12 = 0;
              let count12 = 0;

              summariesForPlayer.forEach((summary) => {
                const turnsNewestFirst =
                  summary.history?.filter((t) => t.playerId === pid) ?? [];
                if (!turnsNewestFirst.length) return;

                // Reuse the same per-match averaging logic as global stats
                const turnsOldestFirst = [...turnsNewestFirst].reverse();
                const effectiveScores = turnsOldestFirst.map((turn) =>
                  turn.isBust ? 0 : getTurnScore(turn)
                );

                const scores9 = effectiveScores.slice(
                  0,
                  Math.min(effectiveScores.length, 3)
                );
                const avg9 =
                  scores9.length > 0
                    ? scores9.reduce((sum, s) => sum + s, 0) / scores9.length
                    : null;

                const scores12 = effectiveScores.slice(
                  0,
                  Math.min(effectiveScores.length, 4)
                );
                const avg12 =
                  scores12.length > 0
                    ? scores12.reduce((sum, s) => sum + s, 0) / scores12.length
                    : null;

                if (avg9 != null) {
                  sum9 += avg9;
                  count9 += 1;
                }
                if (avg12 != null) {
                  sum12 += avg12;
                  count12 += 1;
                }
              });

              tournamentAvg9 = count9 > 0 ? sum9 / count9 : null;
              tournamentAvg12 = count12 > 0 ? sum12 / count12 : null;
            }

            return {
              playerId: pid,
              name: participant?.name || 'Unknown',
              wins,
              matchesPlayed,
              tournamentAvg9,
              tournamentAvg12,
            };
          })
          .sort((a, b) =>
            compareLeagueStandings(a, b, activeTournament.matches ?? [])
          );

        // For cup tournaments, prioritize knockout bracket outcome (final + bronze) for top 4.
        let orderedStats = [...finalStats];
        const standingOrderOverride = activeTournament.standingOrderOverride;
        if (
          standingOrderOverride &&
          standingOrderOverride.length > 0 &&
          (activeTournament.format ?? 'league') === 'league'
        ) {
          orderedStats = applyStandingOrderOverride(orderedStats, standingOrderOverride);
        }
        const tournamentFormat: TournamentFormat = activeTournament.format ?? 'league';

        if (tournamentFormat === 'cup') {
          const matches = activeTournament.matches ?? [];
          const finalMatch = matches.find((m) => m.stage === 'final');
          const bronzeMatch = matches.find((m) => m.stage === 'bronze');

          const rankingIds: string[] = [];

          if (finalMatch && finalMatch.winnerId) {
            const winnerId = finalMatch.winnerId;
            const loserId =
              finalMatch.player1Id === winnerId ? finalMatch.player2Id : finalMatch.player1Id;
            rankingIds.push(winnerId, loserId);
          }

          if (bronzeMatch && bronzeMatch.winnerId) {
            const bronzeWinnerId = bronzeMatch.winnerId;
            const bronzeLoserId =
              bronzeMatch.player1Id === bronzeWinnerId ? bronzeMatch.player2Id : bronzeMatch.player1Id;
            rankingIds.push(bronzeWinnerId, bronzeLoserId);
          }

          const seen = new Set<string>();
          const uniqueHead: string[] = [];
          rankingIds.forEach((id) => {
            if (id && !seen.has(id)) {
              seen.add(id);
              uniqueHead.push(id);
            }
          });

          if (uniqueHead.length > 0) {
            const statById = new Map(orderedStats.map((s) => [s.playerId, s]));
            const headStats = uniqueHead
              .map((id) => statById.get(id))
              .filter((s): s is NonNullable<typeof s> => !!s)
              .map((s, idx) => ({ ...s, place: idx + 1 }));
            // Non-qualifiers: same wins + matchesPlayed → shared place (5,5,7,7…)
            const tailSorted = orderedStats
              .filter((s) => !seen.has(s.playerId))
              .sort(compareRecordOnly);
            const tailStats = assignCompetitionPlaces(
              tailSorted,
              headStats.length + 1
            );
            orderedStats = [...headStats, ...tailStats];
          }
        }

        const finishedTournament = {
          ...activeTournament,
          dateFinished: new Date().toISOString(),
          status: 'finished' as const,
          stage: 'completed' as TournamentStage,
          standings: orderedStats,
        };
        
        // Save to Firestore
        await setDoc(doc(db, 'tournaments', finishedTournament.id), finishedTournament);
    }
    setView('setup');
    setActiveTournamentId(null); // NEW: Clear the active tournament ID
    setActiveMatch(null);
  };

  const quitTournament = async () => {
    if (!window.confirm('Are you sure you want to delete this tournament? This cannot be undone.')) {
      return;
    }
    const tournamentId = activeTournament?.id ?? activeTournamentId;

    // Clear local tournament/match first so App auto-switch won't force tournament view
    setActiveMatch(null);
    setActiveTournament(null);
    setActiveTournamentId(null);
    localStorage.removeItem('darts_active_tournament_id');
    setView('setup');

    if (tournamentId) {
      try {
        await deleteDoc(doc(db, 'tournaments', tournamentId));
      } catch (e) {
        console.error('Error deleting tournament:', e);
      }
    }
  };

  // --- Sessions ---

  const createSession = async (
    players: { id: string; username?: string; email?: string }[]
  ): Promise<boolean> => {
    if (!user) {
      window.alert('You must be signed in to create a session.');
      return false;
    }
    if (activeTournament?.status === 'active') {
      window.alert('Finish or leave the active tournament before creating a session.');
      return false;
    }
    if (activeSession?.status === 'active') {
      window.alert('You are already in an active session.');
      return false;
    }

    const uniquePlayers = Array.from(
      new Map(players.map((p) => [p.id, p])).values()
    ).filter((p) => p.id && !isGuestPlayerId(p.id) && !isBotPlayerId(p.id));

    if (uniquePlayers.length < 2 || uniquePlayers.length > 10) {
      window.alert('A session needs between 2 and 10 players.');
      return false;
    }
    if (!uniquePlayers.some((p) => p.id === user.uid)) {
      window.alert('You must be part of the session you create.');
      return false;
    }

    // Enforce one active session per player
    try {
      for (const p of uniquePlayers) {
        const q = query(
          collection(db, 'sessions'),
          where('playerIds', 'array-contains', p.id),
          where('status', '==', 'active')
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          const name = p.username || p.email || p.id;
          window.alert(`${name} is already in an active session.`);
          return false;
        }
      }
    } catch (e) {
      console.error('Error checking active sessions:', e);
      window.alert('Could not verify active sessions. Try again.');
      return false;
    }

    const newSession: Session = {
      id: generateId(),
      createdBy: user.uid,
      status: 'active',
      playerIds: uniquePlayers.map((p) => p.id),
      playerNames: uniquePlayers.map((p) => p.username || p.email || 'Unknown'),
      matchIds: [],
      dateCreated: new Date().toISOString(),
    };

    try {
      await setDoc(doc(db, 'sessions', newSession.id), newSession);
      setActiveSession(newSession);
      setActiveSessionId(newSession.id);
      return true;
    } catch (e) {
      console.error('Error creating session:', e);
      window.alert('Failed to create session.');
      return false;
    }
  };

  const finishSession = async (sessionId?: string) => {
    if (!user) return;
    const id = sessionId ?? activeSession?.id ?? activeSessionId;
    if (!id) return;

    const session =
      (activeSession?.id === id ? activeSession : null) ||
      sessionHistory.find((s) => s.id === id) ||
      null;

    if (session && session.createdBy !== user.uid) {
      window.alert('Only the session creator can finish it.');
      return;
    }

    if (!window.confirm('Finish this session? New matches will no longer be tagged.')) {
      return;
    }

    try {
      await updateDoc(doc(db, 'sessions', id), {
        status: 'finished',
        dateFinished: new Date().toISOString(),
      });
      if (activeSessionId === id) {
        setActiveSessionId(null);
        setActiveSession(null);
      }
    } catch (e) {
      console.error('Error finishing session:', e);
      window.alert('Failed to finish session.');
    }
  };

  const quitGame = () => {
    if (window.confirm('Are you sure you want to quit this match? It will not be saved.')) {
        setActiveMatch(null);
        setView('setup');
    }
  };

  // --- Game State Calculators ---

  const calculateTurnResult = (
    startPlayers: PlayerScore[], 
    hits: Hit[], 
    mode: GameMode, 
    turnIndex: number,
    checkoutMode: CheckoutMode = 'Any',
    cricketMode: CricketMode = 'Standard'
  ): { updatedPlayers: PlayerScore[], winnerId: string | null, bust: boolean } => {
    
    let tempPlayers: PlayerScore[] = JSON.parse(JSON.stringify(startPlayers));
    let bust = false;
    let winnerId: string | null = null;
    const currentPlayer = tempPlayers[turnIndex];
    const isCricket = mode === GameMode.CRICKET;


    if (isCricket) {
        hits.forEach(hit => {
            // In Standard cricket, we only mark numbers, no points are scored.
            // In Cut-Throat, we mark numbers AND add points to opponents.
            // The processCricketHit function handles both, but we can prevent scoring by passing 'Standard'
            // and then handling points separately if it's Cut-Throat.
            tempPlayers = processCricketHit(tempPlayers, currentPlayer.playerId, hit, cricketMode);
        });
        const p = tempPlayers[turnIndex];
        const allClosed = CRICKET_NUMBERS.every(num => (p.cricketMarks[num] || 0) >= 3);
        if (allClosed) {
            const opponents = tempPlayers.filter(pl => pl.playerId !== p.playerId);
            if (cricketMode === 'Standard') {
                const highestOpponentScore = opponents.reduce((max, pl) => Math.max(max, pl.currentScore), 0);
                // In standard cricket, you win if you close all numbers and your score is >= opponents.
                // Since we are enforcing no points, this simplifies to just closing out.
                // The check is kept for legacy matches but new games will have all scores as 0.
                if (p.currentScore >= highestOpponentScore) winnerId = p.playerId; 
            } else {
                if (opponents.length === 0) {
                    winnerId = p.playerId;
                } else {
                    const lowestOpponentScore = opponents.reduce((min, pl) => Math.min(min, pl.currentScore), Number.MAX_SAFE_INTEGER);
                    if (p.currentScore <= lowestOpponentScore) winnerId = p.playerId;
                }
            }
        }
        // Enforce zero points for Standard Cricket mode after all calculations.
        if (cricketMode === 'Standard') {
            tempPlayers.forEach(p => {
                p.currentScore = 0;
            });
        }
    } else {
        const startScore = currentPlayer?.currentScore;
        bust = checkX01Bust(startScore, hits, checkoutMode);
        if (!bust) {
            const totalTurnScore = hits.reduce((acc, h) => acc + (h.value * h.multiplier), 0);
            tempPlayers[turnIndex].currentScore -= totalTurnScore;
            if (tempPlayers[turnIndex].currentScore === 0) winnerId = currentPlayer.playerId;
        }
    }
    return { updatedPlayers: tempPlayers, winnerId, bust };
  };

  const getTurnScore = (turn: Turn) =>
    turn.hits.reduce((sum, hit) => sum + hit.value * hit.multiplier, 0);

  const computeX01TurnAverages = (
    turnsNewestFirst: Turn[],
    checkoutMode: CheckoutMode = 'Any'
  ) => {
    if (!turnsNewestFirst.length) {
      return {
        avg9: null as number | null,
        avg12: null as number | null,
        highestThrow: 0,
        highestCheckout: null as number | null,
      };
    }

    const turnsOldestFirst = [...turnsNewestFirst].reverse();

    // Bust visits count as 0 for averages / highest throw (e.g. 180 from 150).
    const effectiveScores = turnsOldestFirst.map((turn) => {
      const bust =
        !!turn.isBust ||
        checkX01Bust(turn.startScore, turn.hits ?? [], checkoutMode);
      return bust ? 0 : getTurnScore(turn);
    });

    const highestThrow =
      effectiveScores.length > 0 ? Math.max(...effectiveScores) : 0;

    const scores9 = effectiveScores.slice(0, Math.min(effectiveScores.length, 3));
    const avg9 =
      scores9.length > 0
        ? scores9.reduce((sum, s) => sum + s, 0) / scores9.length
        : null;

    const scores12 = effectiveScores.slice(
      0,
      Math.min(effectiveScores.length, 4)
    );
    const avg12 =
      scores12.length > 0
        ? scores12.reduce((sum, s) => sum + s, 0) / scores12.length
        : null;

    const highestCheckout =
      turnsNewestFirst.length > 0 ? getTurnScore(turnsNewestFirst[0]) : null;

    return { avg9, avg12, highestThrow, highestCheckout };
  };

  const addHit = (hit: Hit) => {
    if (!activeMatch || activeMatch.isFinished) return;
    if (activeMatch.currentTurnHits.length >= 3) return;
    if (activeMatch.mode !== GameMode.CRICKET) {
        const startScore = activeMatch.turnStartPlayers[activeMatch.currentTurnIndex]?.currentScore;
        if (checkX01Bust(startScore, activeMatch.currentTurnHits, activeMatch.checkoutMode)) return;
    }
    const newHits = [...activeMatch.currentTurnHits, hit];
    const { updatedPlayers, winnerId } = calculateTurnResult(
        activeMatch.turnStartPlayers,
        newHits,
        activeMatch.mode,
        activeMatch.currentTurnIndex,
        activeMatch.checkoutMode,
        activeMatch.cricketMode
    );

    setActiveMatch({
        ...activeMatch,
        players: updatedPlayers,
        currentTurnHits: newHits,
        winnerId: winnerId,
        isFinished: !!winnerId
    });
  };

  const undoLastHit = () => {
    if (!activeMatch) return;

    if (activeMatch.winnerOnly && activeMatch.isFinished) {
      setActiveMatch((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          winnerId: null,
          isFinished: false,
          history: [],
          currentTurnHits: [],
        };
      });
      return;
    }

    if (activeMatch.currentTurnHits.length === 0) return;
    
    const newHits = [...activeMatch.currentTurnHits];
    newHits.pop(); // Remove the last hit

    const { updatedPlayers, winnerId } = calculateTurnResult(
        activeMatch.turnStartPlayers,
        newHits,
        activeMatch.mode,
        activeMatch.currentTurnIndex,
        activeMatch.checkoutMode,
        activeMatch.cricketMode
    );

    setActiveMatch({
        ...activeMatch,
        players: updatedPlayers,
        currentTurnHits: newHits,
        winnerId: winnerId,
        isFinished: !!winnerId,
    });
  };

  const rewindToPreviousTurn = () => {
    if (!activeMatch || activeMatch.history.length === 0) return;

    const lastTurn = activeMatch.history[0]; // The turn we are rewinding to
    const newHistory = activeMatch.history.slice(1); // The history before that turn

    // Find the index of the player from the last turn
    const previousPlayerIndex = activeMatch.players.findIndex(p => p.playerId === lastTurn.playerId);

    // Restore the game state to the beginning of the previous turn, with all its hits intact.
    setActiveMatch({
        ...activeMatch,
        currentTurnIndex: previousPlayerIndex,
        history: newHistory,
        turnStartPlayers: lastTurn.turnStartPlayers, // Restore the state from *before* the previous turn
        currentTurnHits: lastTurn.hits,
        players: JSON.parse(JSON.stringify(activeMatch.turnStartPlayers)), // Restore player scores to what they were at the end of the previous turn
        winnerId: null,
        isFinished: false,
    });
  };

  const nextPlayer = () => {
    if (!activeMatch) return;
    const currentPlayer = activeMatch.players[activeMatch.currentTurnIndex];
    const { bust } = calculateTurnResult(
        activeMatch.turnStartPlayers,
        activeMatch.currentTurnHits,
        activeMatch.mode,
        activeMatch.currentTurnIndex,
        activeMatch.checkoutMode,
        activeMatch.cricketMode
    );
    const turn: Turn = {
        playerId: currentPlayer.playerId,
        hits: activeMatch.currentTurnHits,
        startScore: activeMatch.turnStartPlayers[activeMatch.currentTurnIndex].currentScore,
        turnStartPlayers: activeMatch.turnStartPlayers, // Save the state before this turn
        isBust: bust,
    };

    if (activeMatch.isFinished) {
        endMatch();
        return;
    }

    const nextIdx = (activeMatch.currentTurnIndex + 1) % activeMatch.players.length;
    const nextTurnStartPlayers = JSON.parse(JSON.stringify(activeMatch.players));

    setActiveMatch({
        ...activeMatch,
        turnStartPlayers: nextTurnStartPlayers,
        currentTurnIndex: nextIdx,
        history: [turn, ...activeMatch.history],
        currentTurnHits: [],
    });
  };

  /** Auto-play one visit for the bot, then advance (or leave finished for MatchFinishedScreen). */
  const playBotTurn = () => {
    setActiveMatch((prev) => {
      if (!prev || prev.isFinished || prev.winnerOnly) return prev;
      if (!prev.isBotMatch) return prev;

      const current = prev.players[prev.currentTurnIndex];
      if (!current || !isBotPlayerId(current.playerId)) return prev;
      if (prev.currentTurnHits.length > 0) return prev;

      const remaining =
        prev.turnStartPlayers[prev.currentTurnIndex]?.currentScore ?? current.currentScore;
      const hit = generateBotVisitHit(
        remaining,
        prev.checkoutMode ?? 'Any',
        prev.botAvgMin ?? 40,
        prev.botAvgMax ?? 45
      );
      const newHits = [hit];
      const { updatedPlayers, winnerId, bust } = calculateTurnResult(
        prev.turnStartPlayers,
        newHits,
        prev.mode,
        prev.currentTurnIndex,
        prev.checkoutMode,
        prev.cricketMode
      );

      const withHit: Match = {
        ...prev,
        players: updatedPlayers,
        currentTurnHits: newHits,
        winnerId: winnerId,
        isFinished: !!winnerId,
      };

      if (withHit.isFinished) {
        return withHit;
      }

      const turn: Turn = {
        playerId: current.playerId,
        hits: newHits,
        startScore: remaining,
        turnStartPlayers: prev.turnStartPlayers,
        isBust: bust,
      };
      const nextIdx = (prev.currentTurnIndex + 1) % prev.players.length;
      return {
        ...withHit,
        turnStartPlayers: JSON.parse(JSON.stringify(updatedPlayers)),
        currentTurnIndex: nextIdx,
        history: [turn, ...prev.history],
        currentTurnHits: [],
      };
    });
  };

  const generateNextKnockoutRoundIfNeeded = (
    currentMatches: TournamentMatch[],
    tournament: Tournament
  ): TournamentMatch[] => {
    const format: TournamentFormat = tournament.format ?? 'league';
    if (format !== 'cup') return currentMatches;

    const knockoutMatches = currentMatches.filter(
      (m) => m.stage === 'knockout' || m.stage === 'final'
    );
    if (knockoutMatches.length === 0) return currentMatches;

    const existingRounds = knockoutMatches
      .map((m) => m.round ?? 1)
      .filter((r) => r != null);
    const currentMaxRound = existingRounds.length
      ? Math.max(...existingRounds)
      : 1;

    const currentRoundMatches = knockoutMatches.filter(
      (m) => (m.round ?? 1) === currentMaxRound
    );

    // If any match in the current round is unfinished, do nothing.
    if (currentRoundMatches.some((m) => m.status !== 'finished')) {
      return currentMatches;
    }

    const nextRound = currentMaxRound + 1;

    // If there are already matches for the next round, don't generate again.
    const hasNextRound = knockoutMatches.some(
      (m) =>
        (m.round ?? 1) === nextRound &&
        (m.stage === 'knockout' || m.stage === 'final')
    );
    if (hasNextRound) return currentMatches;

    const winners: string[] = [];
    const losers: string[] = [];

    currentRoundMatches.forEach((m) => {
      if (!m.winnerId) return;
      winners.push(m.winnerId);
      const loserId =
        m.player1Id === m.winnerId ? m.player2Id : m.player1Id;
      losers.push(loserId);
    });

    if (winners.length < 2) {
      // No further rounds needed (this was the final)
      return currentMatches;
    }

    const nextRoundMatches: TournamentMatch[] = [];
    const isNextRoundFinal = winners.length === 2;
    const half = winners.length / 2;

    for (let i = 0; i < half; i++) {
      nextRoundMatches.push({
        id: generateId(),
        player1Id: winners[i],
        player2Id: winners[winners.length - 1 - i],
        status: 'pending',
        winnerId: null,
        stage: isNextRoundFinal ? 'final' : 'knockout',
        round: nextRound,
      });
    }

    // If we're moving from semifinals (4 remaining players) to final, create bronze match.
    if (winners.length === 2 && losers.length === 2) {
      nextRoundMatches.push({
        id: generateId(),
        player1Id: losers[0],
        player2Id: losers[1],
        status: 'pending',
        winnerId: null,
        stage: 'bronze',
        round: nextRound,
      });
    }

    if (nextRoundMatches.length === 0) return currentMatches;
    return [...currentMatches, ...nextRoundMatches];
  };

  const endMatch = async (rematch = false) => {
    if (!activeMatch) return;

    const isWinnerOnly = !!activeMatch.winnerOnly;

    // In winner-only mode we must not create fake turns, otherwise X01 averages become 0 and
    // can drag down players' overall averages.
    const fullHistory: Turn[] = isWinnerOnly
      ? activeMatch.history ?? []
      : (() => {
          // The winning turn is created in nextPlayer() but NOT added to history before endMatch()
          // is called. Reconstruct it here so all calculations and saves include it.
          const winningPlayer = activeMatch.players[activeMatch.currentTurnIndex];
          const winningTurn: Turn = {
            playerId: winningPlayer.playerId,
            hits: activeMatch.currentTurnHits,
            startScore:
              activeMatch.turnStartPlayers[activeMatch.currentTurnIndex].currentScore,
            turnStartPlayers: activeMatch.turnStartPlayers,
            isBust: false,
          };
          return [winningTurn, ...activeMatch.history];
        })();

    // --- Achievement counters to persist on player profiles ---
    // These are derived from the match turn history and then written into each player's
    // Firestore doc (users/{uid}) when the match ends.
    const achievementCountsByPlayerId: Record<
      string,
      { counter180: number; counter280: number }
    > = Object.fromEntries(
      activeMatch.players.map((p) => [p.playerId, { counter180: 0, counter280: 0 }])
    );

    const checkoutMode: CheckoutMode = activeMatch.checkoutMode ?? 'Any';
    const cricketMode: CricketMode = activeMatch.cricketMode ?? 'Standard';

    fullHistory.forEach((turn) => {
      const startPlayers = turn.turnStartPlayers ?? [];
      if (!startPlayers.length) return;

      const turnIndex = startPlayers.findIndex((p) => p.playerId === turn.playerId);
      if (turnIndex < 0) return;

      const { bust, updatedPlayers } = calculateTurnResult(
        startPlayers,
        turn.hits,
        activeMatch.mode,
        turnIndex,
        checkoutMode,
        cricketMode
      );

      // 180 counter: only count non-bust visits (bust from e.g. 150 + 180 must not count).
      if (!bust && getTurnScore(turn) === 180) {
        const playerEntry = achievementCountsByPlayerId[turn.playerId];
        if (playerEntry) playerEntry.counter180 += 1;
      }
    });

    // Save Match to Firestore
    if(activeMatch.players.length >= 2){
      try {
        const summary: MatchSummary = {
          id: activeMatch.id,
          date: activeMatch.date,
          mode: activeMatch.mode,
          ...(activeMatch.cricketMode != null && { cricketMode: activeMatch.cricketMode }),
          ...(activeMatch.tournamentId != null && { tournamentId: activeMatch.tournamentId }),
          ...(activeMatch.tournamentMatchId != null && { tournamentMatchId: activeMatch.tournamentMatchId }),
          ...(activeMatch.sessionId != null && { sessionId: activeMatch.sessionId }),
          ...(activeMatch.isBotMatch
            ? {
                isBotMatch: true,
                botAvgMin: activeMatch.botAvgMin,
                botAvgMax: activeMatch.botAvgMax,
              }
            : {}),
          playerIds: activeMatch.players.map(p => p.playerId),
          winnerId: activeMatch.winnerId || '',
          winnerName: matchPlayerProfiles.find(p => p.id === activeMatch.winnerId)?.username || 'Unknown',
          playerNames: activeMatch.players.map(p => matchPlayerProfiles.find(pl => pl.id === p.playerId)?.username || (p as any).username || 'Unknown'),
          finalScores: activeMatch.players.map(p => ({
              playerId: p.playerId,
              name: matchPlayerProfiles.find(pl => pl.id === p.playerId)?.username || (p as any).username || 'Unknown',
              score: p.currentScore
            })
          ),
          history: fullHistory,
        };

        console.log(summary)

        const matchDocRef = await addDoc(collection(db, 'matches'), summary);

        if (activeMatch.sessionId) {
          try {
            await updateDoc(doc(db, 'sessions', activeMatch.sessionId), {
              matchIds: arrayUnion(matchDocRef.id),
            });
          } catch (sessionErr) {
            console.error('Error linking match to session:', sessionErr);
          }
        }
    } catch (e) {
        console.error("Error saving match:", e);
    }
    }

    // Bot practice matches are saved but excluded from live player stats
    if (!activeMatch.isBotMatch) {
    // Update Player Stats in Firestore
    const isX01 = activeMatch.mode === GameMode.X01_301 || activeMatch.mode === GameMode.X01_501;
    const streakEligible = isEligibleWinStreakMatch({
      mode: activeMatch.mode,
      playerIds: activeMatch.players.map((p) => p.playerId),
      winnerId: activeMatch.winnerId || '',
    });

    await Promise.all(activeMatch.players.map(async (mp) => {
      try {
        const userRef = doc(db, 'users', mp.playerId);
        const userSnap = await getDoc(userRef);
        if (!userSnap.exists()) return;

        const userData = userSnap.data();

        const achievementCounts = achievementCountsByPlayerId[mp.playerId] ?? {
          counter180: 0,
          counter280: 0,
        };

        // fullHistory is newest-first
        const playerTurnsNewestFirst = fullHistory.filter(t => t.playerId === mp.playerId);
        const { avg9, avg12, highestThrow, highestCheckout } =
          computeX01TurnAverages(playerTurnsNewestFirst, checkoutMode);

        const updates: Record<string, any> = {
          allTimeHighestThrow: Math.max(userData.allTimeHighestThrow ?? 0, highestThrow),
          counter180: (userData.counter180 ?? 0) + achievementCounts.counter180,
          counter280: (userData.counter280 ?? 0) + achievementCounts.counter280,
        };

        if (streakEligible) {
          const prevBest = typeof userData.bestWinStreak === 'number' ? userData.bestWinStreak : 0;
          const prevCurrent = typeof userData.currentWinStreak === 'number' ? userData.currentWinStreak : 0;
          if (mp.playerId === activeMatch.winnerId) {
            const nextCurrent = prevCurrent + 1;
            updates.currentWinStreak = nextCurrent;
            updates.bestWinStreak = Math.max(prevBest, nextCurrent);
          } else {
            updates.currentWinStreak = 0;
            updates.bestWinStreak = prevBest;
          }
        }

        if (isX01 && playerTurnsNewestFirst.length >= 1) {
          if (avg9 != null) {
          const count9 = userData.x01Matches9DartCount ?? 0;
          updates.best9DartAvg = Math.max(userData.best9DartAvg ?? 0, avg9);
          updates.overall9DartAvg = ((userData.overall9DartAvg ?? 0) * count9 + avg9) / (count9 + 1);
          updates.x01Matches9DartCount = count9 + 1;
          }

          if (avg12 != null) {
          const count12 = userData.x01Matches12DartCount ?? 0;
          updates.best12DartAvg = Math.max(userData.best12DartAvg ?? 0, avg12);
          updates.overall12DartAvg = ((userData.overall12DartAvg ?? 0) * count12 + avg12) / (count12 + 1);
          updates.x01Matches12DartCount = count12 + 1;
          }

          if (mp.playerId === activeMatch.winnerId && playerTurnsNewestFirst.length > 0) {
            if (highestCheckout != null) {
              updates.allTimeHighestCheckout = Math.max(userData.allTimeHighestCheckout ?? 0, highestCheckout);
            }
          }
        }

        await updateDoc(userRef, updates);
      } catch (e) {
        console.error(`Error updating stats for player ${mp.playerId}:`, e);
      }
    }));
    }

    // Handle Tournament Update
    if (activeMatch.tournamentId && activeMatch.tournamentMatchId && activeTournament) {
        let updatedMatches = activeTournament.matches.map(m => {
            if (m.id === activeMatch.tournamentMatchId) {
                return {
                    ...m,
                    status: 'finished' as const,
                    winnerId: activeMatch.winnerId
                };
            }
            return m;
        });

        updatedMatches = generateNextKnockoutRoundIfNeeded(updatedMatches, activeTournament);

        const isTournamentFinished = updatedMatches.every(m => m.status === 'finished');

        // The activeTournament state is now managed by the Firestore listener,
        // so we don't need to call setActiveTournament directly here.
        // The updateDoc will trigger the listener, which will then update the state.
        const updatedTournamentData = {
            status: isTournamentFinished ? 'finished' : 'active',
            matches: updatedMatches
        };
        try {
          await updateDoc(doc(db, 'tournaments', activeTournament.id), { matches: updatedMatches, status: isTournamentFinished ? 'finished' : 'active' });
        } catch (e) {
          console.error("Error updating tournament match results:", e);
        }
    }

    if (rematch) {
      rematchReversed();
      setView('game');
    } else {
      setActiveMatch(null);
      if (activeMatch.tournamentId) {
        setView('tournament');
      } else {
        setView('setup');
      }
    }
  };

  const resumeMatch = () => {};

  const exportData = () => {
    return JSON.stringify({
        matchHistory, // Keep match history for export
        tournamentHistory, // Keep tournament history for export
        sessionHistory,
        activeMatch, // Active match is still local state
        // activeTournament is now fetched from DB, so no need to export it from local state
    });
  };

  return (
    <GameContext.Provider value={{ 
        activeMatch, activeTournament, tournamentHistory,
        activeSession, sessionHistory,
        startMatch, createTournament, startTournamentMatch, finishAndSaveTournament, saveStandingOrderOverride, generateTiebreakerMatches, startCupKnockoutStage, switchTournamentMatchWinner, quitTournament,
        createSession, finishSession,
        restartGame, quitGame, rotatePlayerOrder, rematchReversed, rewindToPreviousTurn, setView,
        addHit, undoLastHit, selectWinnerOnly, nextPlayer, playBotTurn, matchHistory, endMatch, resumeMatch, 
        exportData, matchPlayerProfiles,
        setupPlayers, setSetupPlayers,
        setupMode, setSetupMode,
        setupCheckoutMode, setSetupCheckoutMode,
        setupCricketMode, setSetupCricketMode,
        setupIsTournament, setSetupIsTournament,
        setupWinnerOnly, setSetupWinnerOnly,
        setupTournamentFormat, setSetupTournamentFormat,
        setupCupGroupCount, setSetupCupGroupCount,
        setupCupPlayersPerGroup, setSetupCupPlayersPerGroup,
        setupCupAdvancingPerGroup, setSetupCupAdvancingPerGroup,
    }}>
      {children}
    </GameContext.Provider>
  );
};

export const useGame = () => {
  const context = useContext(GameContext);
  if (!context) throw new Error('useGame must be used within a GameProvider');
  return context;
};
