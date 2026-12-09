import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { MatchSummary, Session } from '../types';
import { computeX01TurnAverages } from './x01Averages';
import { h2hPairId, isEligibleH2hMatch, sortedPair } from './h2h';
import { isPersistedPlayerId, wlModeFromMatch } from './wlByMonth';

export type SessionModePlayerStats = {
  played: number;
  wins: number;
  losses: number;
  avg12Sum?: number;
  avg12Count?: number;
  highestCheckout?: number;
};

export type SessionPlayerStats = {
  x01?: SessionModePlayerStats;
  cricket?: SessionModePlayerStats;
};

export type SessionPairH2h = Record<string, { x01?: Record<string, number> }>;

export type SessionAggregates = {
  playerStats: Record<string, SessionPlayerStats>;
  pairH2h: SessionPairH2h;
};

const emptyModeStats = (): SessionModePlayerStats => ({
  played: 0,
  wins: 0,
  losses: 0,
  avg12Sum: 0,
  avg12Count: 0,
  highestCheckout: 0,
});

export const emptySessionAggregates = (): SessionAggregates => ({
  playerStats: {},
  pairH2h: {},
});

const ensureMode = (
  playerStats: Record<string, SessionPlayerStats>,
  playerId: string,
  mode: 'x01' | 'cricket'
): SessionModePlayerStats => {
  if (!playerStats[playerId]) playerStats[playerId] = {};
  if (!playerStats[playerId][mode]) {
    playerStats[playerId][mode] = emptyModeStats();
  }
  return playerStats[playerId][mode]!;
};

/**
 * Apply one finished (non-bot) match into session aggregates (mutates and returns).
 */
export const applyMatchToSessionAggregates = (
  agg: SessionAggregates,
  match: MatchSummary & { checkoutMode?: string }
): SessionAggregates => {
  if (match.isBotMatch) return agg;
  if (!match.winnerId || !Array.isArray(match.playerIds)) return agg;

  const mode = wlModeFromMatch(match.mode);
  const checkoutMode = (match.checkoutMode as 'Any' | 'Double') ?? 'Any';
  const isX01 = mode === 'x01';

  for (const playerId of match.playerIds) {
    if (!isPersistedPlayerId(playerId)) continue;
    const bucket = ensureMode(agg.playerStats, playerId, mode);
    bucket.played += 1;
    if (match.winnerId === playerId) bucket.wins += 1;
    else bucket.losses += 1;

    if (isX01 && match.history?.length) {
      const turns = match.history.filter((t) => t.playerId === playerId);
      if (turns.length) {
        const { avg12, highestCheckout } = computeX01TurnAverages(
          turns,
          checkoutMode
        );
        if (avg12 != null) {
          bucket.avg12Sum = (bucket.avg12Sum ?? 0) + avg12;
          bucket.avg12Count = (bucket.avg12Count ?? 0) + 1;
        }
        if (
          match.winnerId === playerId &&
          highestCheckout != null &&
          highestCheckout > 0
        ) {
          bucket.highestCheckout = Math.max(
            bucket.highestCheckout ?? 0,
            highestCheckout
          );
        }
      }
    }
  }

  if (isEligibleH2hMatch(match) && mode === 'x01') {
    const [p1, p2] = match.playerIds;
    const pairId = h2hPairId(p1, p2);
    const [a, b] = sortedPair(p1, p2);
    if (!agg.pairH2h[pairId]) {
      agg.pairH2h[pairId] = { x01: { [a]: 0, [b]: 0 } };
    }
    if (!agg.pairH2h[pairId].x01) {
      agg.pairH2h[pairId].x01 = { [a]: 0, [b]: 0 };
    }
    const winnerId = match.winnerId!;
    agg.pairH2h[pairId].x01![winnerId] =
      (agg.pairH2h[pairId].x01![winnerId] ?? 0) + 1;
  }

  return agg;
};

export const buildSessionAggregatesFromMatches = (
  matches: MatchSummary[]
): SessionAggregates => {
  const agg = emptySessionAggregates();
  for (const m of matches) {
    applyMatchToSessionAggregates(agg, m);
  }
  return agg;
};

/**
 * After a match is saved into a session: merge aggregates onto the session doc.
 */
export const updateSessionAggregatesForMatch = async (
  sessionId: string,
  match: MatchSummary
): Promise<SessionAggregates | null> => {
  if (!sessionId || match.isBotMatch) return null;
  const ref = doc(db, 'sessions', sessionId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;

  const data = snap.data() as Session;
  const agg: SessionAggregates = {
    playerStats: { ...(data.playerStats ?? {}) },
    pairH2h: { ...(data.pairH2h ?? {}) },
  };
  // deep-ish copy nested mode buckets so we don't mutate cached state oddly
  for (const uid of Object.keys(agg.playerStats)) {
    agg.playerStats[uid] = {
      x01: agg.playerStats[uid].x01
        ? { ...agg.playerStats[uid].x01 }
        : undefined,
      cricket: agg.playerStats[uid].cricket
        ? { ...agg.playerStats[uid].cricket }
        : undefined,
    };
  }
  for (const pairId of Object.keys(agg.pairH2h)) {
    agg.pairH2h[pairId] = {
      x01: agg.pairH2h[pairId].x01
        ? { ...agg.pairH2h[pairId].x01 }
        : undefined,
    };
  }

  applyMatchToSessionAggregates(agg, match);
  await updateDoc(ref, {
    playerStats: agg.playerStats,
    pairH2h: agg.pairH2h,
  });
  return agg;
};

/**
 * One-shot backfill: for each session, rebuild playerStats + pairH2h from matches.
 */
export const recalculateAllSessionStats = async (): Promise<{
  sessionsUpdated: number;
  sessionsFailed: number;
  matchesScanned: number;
  failedSessionIds: string[];
}> => {
  const sessionSnaps = await getDocs(collection(db, 'sessions'));
  const sessions = sessionSnaps.docs.map(
    (d) => ({ id: d.id, ...d.data() } as Session)
  );

  let matchesScanned = 0;
  const failedSessionIds: string[] = [];
  let sessionsUpdated = 0;

  for (const session of sessions) {
    try {
      let matches: MatchSummary[] = [];
      if (session.matchIds?.length) {
        const snaps = await Promise.all(
          session.matchIds.map((id) => getDoc(doc(db, 'matches', id)))
        );
        matches = snaps
          .filter((s) => s.exists())
          .map((s) => ({ id: s.id, ...s.data() } as MatchSummary));
      } else {
        const q = query(
          collection(db, 'matches'),
          where('sessionId', '==', session.id)
        );
        const snap = await getDocs(q);
        matches = snap.docs.map(
          (d) => ({ ...d.data(), id: d.id } as MatchSummary)
        );
      }
      matchesScanned += matches.length;
      const agg = buildSessionAggregatesFromMatches(matches);
      await updateDoc(doc(db, 'sessions', session.id), {
        playerStats: agg.playerStats,
        pairH2h: agg.pairH2h,
      });
      sessionsUpdated += 1;
    } catch (e) {
      console.error(`Failed session stats backfill for ${session.id}:`, e);
      failedSessionIds.push(session.id);
    }
  }

  return {
    sessionsUpdated,
    sessionsFailed: failedSessionIds.length,
    matchesScanned,
    failedSessionIds,
  };
};

/** Local-calendar day bounds [start, end). `ymd` = YYYY-MM-DD. */
export const localDayBounds = (
  ymd: string
): { startMs: number; endMs: number; startIso: string; endIso: string } => {
  const [y, m, d] = ymd.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) {
    throw new Error(`Invalid day: ${ymd}`);
  }
  const start = new Date(y, m - 1, d, 0, 0, 0, 0);
  const end = new Date(y, m - 1, d + 1, 0, 0, 0, 0);
  return {
    startMs: start.getTime(),
    endMs: end.getTime(),
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
};

export const yesterdayLocalYmd = (now = new Date()): string => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/**
 * Pick non-bot, untagged matches in a local day and the human roster that played them.
 */
export const selectMatchesForLocalDaySession = (
  matches: MatchSummary[],
  startMs: number,
  endMs: number
): { playerIds: string[]; matches: MatchSummary[] } => {
  const dayMatches = matches.filter((m) => {
    if (m.isBotMatch) return false;
    if (m.sessionId) return false;
    if (!m.winnerId || !Array.isArray(m.playerIds) || m.playerIds.length < 2) {
      return false;
    }
    if (!m.playerIds.every((id) => isPersistedPlayerId(id))) return false;
    const t = new Date(m.date).getTime();
    if (Number.isNaN(t) || t < startMs || t >= endMs) return false;
    return true;
  });

  const playerIdSet = new Set<string>();
  dayMatches.forEach((m) => m.playerIds.forEach((id) => playerIdSet.add(id)));
  const playerIds = Array.from(playerIdSet).sort();

  return { playerIds, matches: dayMatches };
};

/**
 * One-shot: create a finished session for a local calendar day from historical matches,
 * tag those matches with sessionId, and write playerStats / pairH2h.
 */
export const createFinishedSessionForLocalDay = async (opts: {
  ymd: string;
  createdBy: string;
  sessionId?: string;
}): Promise<{
  sessionId: string;
  playerIds: string[];
  playerNames: string[];
  matchesTagged: number;
  matchesScanned: number;
}> => {
  const { startMs, endMs, startIso } = localDayBounds(opts.ymd);
  const snaps = await getDocs(collection(db, 'matches'));
  // Firestore doc id must win — MatchSummary.id in the payload is the client match id.
  const allMatches: MatchSummary[] = snaps.docs.map(
    (d) => ({ ...d.data(), id: d.id } as MatchSummary)
  );

  const { playerIds, matches } = selectMatchesForLocalDaySession(
    allMatches,
    startMs,
    endMs
  );

  if (playerIds.length < 2) {
    throw new Error(
      `Not enough players with untagged matches on ${opts.ymd} (found ${playerIds.length}).`
    );
  }
  if (playerIds.length > 10) {
    throw new Error(
      `Too many players on ${opts.ymd} (${playerIds.length}); sessions support max 10.`
    );
  }
  if (matches.length === 0) {
    throw new Error(`No untagged matches found on ${opts.ymd}.`);
  }

  const nameById = new Map<string, string>();
  await Promise.all(
    playerIds.map(async (uid) => {
      const userSnap = await getDoc(doc(db, 'users', uid));
      if (!userSnap.exists()) {
        nameById.set(uid, uid);
        return;
      }
      const data = userSnap.data() as { username?: string; email?: string };
      nameById.set(uid, data.username || data.email || uid);
    })
  );

  // Prefer names from match finalScores / playerNames when available
  for (const m of matches) {
    m.playerIds.forEach((uid, idx) => {
      const fromScores = m.finalScores?.find((fs) => fs.playerId === uid)?.name;
      const fromNames = m.playerNames?.[idx];
      const candidate = fromScores || fromNames;
      if (candidate && (!nameById.get(uid) || nameById.get(uid) === uid)) {
        nameById.set(uid, candidate);
      }
    });
  }

  const playerNames = playerIds.map((id) => nameById.get(id) || id);
  // Stable id so a failed/retry run overwrites the same retro session doc.
  const sessionId = opts.sessionId || `retro_${opts.ymd}`;
  const matchIds = matches.map((m) => m.id);
  const agg = buildSessionAggregatesFromMatches(matches);

  const session: Session = {
    id: sessionId,
    createdBy: opts.createdBy,
    status: 'finished',
    playerIds,
    playerNames,
    matchIds,
    dateCreated: startIso,
    dateFinished: new Date(endMs - 1).toISOString(),
    playerStats: agg.playerStats,
    pairH2h: agg.pairH2h,
  };

  // Tag matches first (Firestore doc ids), then write/overwrite the session.
  const CHUNK = 400;
  for (let i = 0; i < matches.length; i += CHUNK) {
    const chunk = matches.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    chunk.forEach((m) => {
      batch.update(doc(db, 'matches', m.id), { sessionId });
    });
    await batch.commit();
  }

  await setDoc(doc(db, 'sessions', sessionId), session);

  return {
    sessionId,
    playerIds,
    playerNames,
    matchesTagged: matches.length,
    matchesScanned: allMatches.length,
  };
};

/** UI helper: flatten x01/cricket player row from session aggregates. */
export const sessionPlayerRow = (
  session: Session,
  playerId: string,
  mode: 'x01' | 'cricket'
): {
  playerId: string;
  name: string;
  played: number;
  wins: number;
  losses: number;
  avg12Sum: number;
  avg12Count: number;
  highestCheckout: number;
} => {
  const index = session.playerIds.indexOf(playerId);
  const name =
    (index >= 0 ? session.playerNames[index] : undefined) || playerId;
  const bucket = session.playerStats?.[playerId]?.[mode];
  return {
    playerId,
    name,
    played: bucket?.played ?? 0,
    wins: bucket?.wins ?? 0,
    losses: bucket?.losses ?? 0,
    avg12Sum: bucket?.avg12Sum ?? 0,
    avg12Count: bucket?.avg12Count ?? 0,
    highestCheckout: bucket?.highestCheckout ?? 0,
  };
};

export const sessionPairRowsFromAgg = (
  session: Session
): Array<{
  aId: string;
  bId: string;
  aName: string;
  bName: string;
  aWins: number;
  bWins: number;
  played: number;
}> => {
  const rows: Array<{
    aId: string;
    bId: string;
    aName: string;
    bName: string;
    aWins: number;
    bWins: number;
    played: number;
  }> = [];

  for (let i = 0; i < session.playerIds.length; i++) {
    for (let j = i + 1; j < session.playerIds.length; j++) {
      const aId = session.playerIds[i];
      const bId = session.playerIds[j];
      const aName = session.playerNames[i] || aId;
      const bName = session.playerNames[j] || bId;
      const pairId = h2hPairId(aId, bId);
      const x01 = session.pairH2h?.[pairId]?.x01 ?? {};
      const aWins = x01[aId] ?? 0;
      const bWins = x01[bId] ?? 0;
      const played = aWins + bWins;
      rows.push({ aId, bId, aName, bName, aWins, bWins, played });
    }
  }

  return rows.sort(
    (a, b) => b.played - a.played || a.aName.localeCompare(b.aName)
  );
};
