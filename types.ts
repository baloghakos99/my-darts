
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
  
  // Tournament context (optional)
  tournamentId?: string;
  tournamentMatchId?: string;
}

export interface MatchSummary {
  id: string;
  date: string;
  mode: GameMode;
  cricketMode?: CricketMode;
  // Tournament linkage (optional)
  tournamentId?: string;
  tournamentMatchId?: string;
  playerIds: string[];    // IDs of participants
  winnerId: string;       // ID of winner
  playerNames: string[];  // Display names
  winnerName: string;     // Display winner
  finalScores: { playerId: string; name: string; score: number }[];
  history?: Turn[];       // Full turn-by-turn record
}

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
  }[];
}
