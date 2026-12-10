
export enum GameMode {
  X01_301 = '301',
  X01_501 = '501',
  CRICKET = 'Cricket',
}

export type CheckoutMode = 'Any' | 'Double';
export type CricketMode = 'Standard' | 'CutThroat';

// Tournament formats and stages
export type TournamentFormat = 'league' | 'cup';

// High-level tournament lifecycle stage
export type TournamentStage = 'league' | 'groups' | 'knockout' | 'completed';

export interface Player {
  id: string;
  name: string;
  gamesPlayed: number;
  gamesWon: number;

  // X01 averages (first 3 rounds = 9 darts, first 4 rounds = 12 darts)
  best9DartAvg?: number;
  overall9DartAvg?: number;
  x01Matches9DartCount?: number;

  best12DartAvg?: number;
  overall12DartAvg?: number;
  x01Matches12DartCount?: number;

  // All-time records
  allTimeHighestThrow?: number;    // best single-visit score (all modes)
  allTimeHighestCheckout?: number; // highest winning turn score (X01 only)

  // Win streaks (1v1 X01 / winner-only; Cricket excluded)
  bestWinStreak?: number;
  currentWinStreak?: number;

  /**
   * Aggregated wins/losses by calendar year → month → mode.
   * Shape: { "2026": { "03": { x01: { w, l }, cricket?: { w, l } } } }
   */
  wlByMonth?: Record<
    string,
    Record<string, { x01?: { w: number; l: number }; cricket?: { w: number; l: number } }>
  >;

  /** Lean finished-tournament placements for Stats without loading all tournaments. */
  tournamentResults?: Array<{
    tournamentId: string;
    date: string;
    place: number;
    tournamentAvg12?: number;
    winnerOnly?: boolean;
  }>;

  /**
   * All-time W/L vs each bot band, keyed by bot id (`bot_40_45`).
   * Powers the Bots tab without scanning match history.
   */
  botStats?: Record<
    string,
    {
      botId: string;
      botName: string;
      avgMin: number | null;
      avgMax: number | null;
      userWins: number;
      botWins: number;
      played: number;
    }
  >;
}

export interface Hit {
  value: number;
  multiplier: 1 | 2 | 3;
  isBull: boolean;
  isTurnScore?: boolean; // Flag for 'per-turn' input mode
  timestamp: number;
}

export interface PlayerScore {
  playerId: string;
  currentScore: number; // Used for X01 (remaining) and Cricket (accumulated points)
  cricketMarks: Record<number, number>; // 15-20, 25 (Bull)
  initialScore: number;
}

export interface Turn {
  playerId: string;
  hits: Hit[];
  startScore: number; // Snapshot of score before turn (for bust logic)
  turnStartPlayers: PlayerScore[];
  isBust?: boolean;   // True when the game's own bust logic reverted the score
}

export interface Match {
  id: string;
  date: string;
  mode: GameMode;
  checkoutMode?: CheckoutMode; // 'Any' (Single Out) or 'Double'
  cricketMode?: CricketMode; // 'Standard' (Basic) or 'CutThroat' (Counter)
  players: PlayerScore[]; // Current state
  turnStartPlayers: PlayerScore[]; // Snapshot at start of turn (for accurate replay/undo)
  currentTurnIndex: number; // Round robin index
  history: Turn[]; // Completed turns
  currentTurnHits: Hit[]; // Hits in the current active turn
  winnerId: string | null;
  isFinished: boolean;

  /**
   * Winner-only mode (e.g. pub counter):
   * players do not enter per-turn scores; they only pick the winner.
   * X01 averaging/stat updates are skipped for this match.
   */
  winnerOnly?: boolean;

  /**
   * Practice match vs CPU bot. Saved for future bot-stats, excluded from live player stats.
   */
  isBotMatch?: boolean;
  botAvgMin?: number;
  botAvgMax?: number;
  
  // Tournament context (optional)
  tournamentId?: string;
  tournamentMatchId?: string;

  // Session context (optional) — freeform grouping of matches among fixed players
  sessionId?: string;
}

export interface MatchSummary {
  id: string;
  date: string;
  mode: GameMode;
  cricketMode?: CricketMode;
  // Tournament linkage (optional)
  tournamentId?: string;
  tournamentMatchId?: string;
  // Session linkage (optional)
  sessionId?: string;
  playerIds: string[];    // IDs of participants
  winnerId: string;       // ID of winner
  playerNames: string[];  // Display names
  winnerName: string;     // Display winner
  finalScores: { playerId: string; name: string; score: number }[];
  history?: Turn[];       // Full turn-by-turn record
  /** Practice vs bot — excluded from current player stats aggregations */
  isBotMatch?: boolean;
  botAvgMin?: number;
  botAvgMax?: number;
}

// --- Session Types ---

export type SessionStatus = 'active' | 'finished';

/**
 * Informal play session among a fixed roster of friends.
 * While active, eligible freeform (incl. pub-counter) and tournament matches among session players are tagged with sessionId.
 */
export interface Session {
  id: string;
  createdBy: string;
  status: SessionStatus;
  playerIds: string[];
  playerNames: string[];
  matchIds?: string[];
  dateCreated: string;
  dateFinished?: string;
  /**
   * Aggregated per-player stats for the Stats → Sessions tab (no match reads needed).
   */
  playerStats?: Record<
    string,
    {
      x01?: {
        played: number;
        wins: number;
        losses: number;
        avg12Sum?: number;
        avg12Count?: number;
        highestCheckout?: number;
      };
      cricket?: {
        played: number;
        wins: number;
        losses: number;
      };
    }
  >;
  /** 1v1 X01 pair wins within this session, keyed by sorted uidA_uidB. */
  pairH2h?: Record<string, { x01?: Record<string, number> }>;
}

/** Avg band + realistic checkout success rate (when on a finish) + skill label + display name. */
export const BOT_AVG_BANDS: {
  min: number;
  max: number;
  label: string;
  checkoutMin: number;
  checkoutMax: number;
  skillLabel: string;
  name: string;
}[] = [
  { min: 30, max: 35, label: '30–35', checkoutMin: 0.08, checkoutMax: 0.12, skillLabel: 'Kezdő / alkalmi', name: 'Rookie Rob' },
  { min: 35, max: 40, label: '35–40', checkoutMin: 0.1, checkoutMax: 0.14, skillLabel: 'Kezdő / fejlődő', name: 'Soft-Tip Sam' },
  { min: 40, max: 45, label: '40–45', checkoutMin: 0.12, checkoutMax: 0.17, skillLabel: 'Kocsmai / amatőr', name: 'Pub Pete' },
  { min: 45, max: 50, label: '45–50', checkoutMin: 0.15, checkoutMax: 0.2, skillLabel: 'Stabil amatőr', name: 'Steady Steve' },
  { min: 50, max: 55, label: '50–55', checkoutMin: 0.18, checkoutMax: 0.24, skillLabel: 'Haladó amatőr', name: 'Double Dave' },
  { min: 55, max: 60, label: '55–60', checkoutMin: 0.22, checkoutMax: 0.28, skillLabel: 'Alsóbb ligás klub', name: 'League Larry' },
  { min: 60, max: 65, label: '60–65', checkoutMin: 0.25, checkoutMax: 0.32, skillLabel: 'Erős klubjátékos', name: 'Checkout Chris' },
  { min: 65, max: 70, label: '65–70', checkoutMin: 0.3, checkoutMax: 0.37, skillLabel: 'Megyei / NB alja', name: 'Triple Tony' },
  { min: 70, max: 75, label: '70–75', checkoutMin: 0.35, checkoutMax: 0.42, skillLabel: 'Kiváló amatőr / félprofi', name: 'Bullseye Bill' },
];

export const getBotAvgBand = (avgMin: number, avgMax: number) =>
  BOT_AVG_BANDS.find((b) => b.min === avgMin && b.max === avgMax) ??
  BOT_AVG_BANDS.find((b) => avgMin >= b.min && avgMax <= b.max) ??
  BOT_AVG_BANDS[2];

export const isBotPlayerId = (id: string): boolean => id.startsWith('bot_');

// --- Tournament Types ---

export interface TournamentMatch {
  id: string;
  player1Id: string;
  player2Id: string;
  status: 'pending' | 'active' | 'finished';
  winnerId: string | null;

  // Optional metadata for advanced formats (cup)
  // For legacy league tournaments these fields are typically undefined.
  stage?: 'league' | 'group' | 'knockout' | 'bronze' | 'final';
  groupId?: string;
  round?: number;
}

export interface Tournament {
  id: string;
  status: 'active' | 'finished';
  mode: GameMode; // All matches in tournament follow this mode
  checkoutMode?: CheckoutMode;
  cricketMode?: CricketMode;
  playerIds: string[];
  participants?: { id: string; name: string }[]; // Snapshot of player names
  matches: TournamentMatch[];
  dateCreated: string;
  dateFinished?: string;

  /**
   * Winner-only mode flag that gets copied onto each tournament match.
   */
  winnerOnly?: boolean;
  /**
   * Optional tournament format and stage.
   * Legacy tournaments without these fields are treated as a simple league.
   */
  format?: TournamentFormat;
  stage?: TournamentStage;

  /**
   * Cup-specific configuration and grouping metadata.
   * Only present when format === 'cup'.
   */
  cupConfig?: {
    groupCount: number;
    playersPerGroup: number;
    advancingPerGroup: number;
  };
  groups?: {
    id: string;
    name: string;
    playerIds: string[];
  }[];

  standings?: {
    playerId: string;
    name: string;
    wins: number;
    matchesPlayed: number;
    tournamentAvg9?: number | null;
    tournamentAvg12?: number | null;
    /**
     * Competition place (1-based). Tied cup non-qualifiers with the same
     * wins + matchesPlayed share a place; the next place skips ahead.
     */
    place?: number;
  }[];

  /**
   * Manual order for a circular head-to-head tie (league podium / cup advancement).
   * May include players from multiple cup groups; each group's standings applies
   * only the subset that belongs to that group.
   */
  standingOrderOverride?: string[];
}

// --- Camera companion / assisted scoring ---

export type LiveSessionStatus = 'pairing' | 'active' | 'ended';

export type CameraProposalStatus = 'pending' | 'accepted' | 'rejected' | 'edited';

export interface CameraProposal {
  id: string;
  value: number;
  multiplier: 1 | 2 | 3;
  isBull: boolean;
  confidence: number;
  tipXY?: { x: number; y: number };
  createdAt: number;
  status: CameraProposalStatus;
}

export interface BoardCalibration {
  cx: number;
  cy: number;
  /** Outer double ring radius in image pixels */
  outerRadius: number;
  /** Radians: angle of the center of sector 20, measured from image top clockwise */
  sector20Angle: number;
}

export interface LiveSession {
  id: string;
  pairCode: string;
  hostUid: string;
  cameraUid: string | null;
  status: LiveSessionStatus;
  matchId: string | null;
  cameraOnline: boolean;
  calibrated: boolean;
  calibration?: BoardCalibration | null;
  proposal: CameraProposal | null;
  lastAck: {
    proposalId: string;
    status: CameraProposalStatus;
    at: number;
  } | null;
  createdAt: number;
  updatedAt: number;
}
