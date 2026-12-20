
import React, { useState, useEffect, useMemo } from 'react';
import { useGame } from '../../context/GameContext';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, PieChart, Pie, Legend, LabelList, LineChart, Line, CartesianGrid, ReferenceLine, ReferenceArea } from 'recharts';
import { BarChart3, Trophy, Swords, User, Medal, ChevronDown, ChevronUp, Info, Crown, Bot, Users, Plus, X, ArrowLeft } from 'lucide-react';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { GameMode, Tournament } from '../../types';
import { botStatsToSortedRecords } from '../../utils/botStats';
import { checkX01Bust } from '../../utils/scoring';
import { getStandingPlace } from '../../utils/leagueStandings';
import { monthlyWlForYear, sumModeWl } from '../../utils/wlByMonth';
import {
  summarizeTournamentResults,
  tournamentResultSeries,
  uniqueLabelsForSeries,
} from '../../utils/tournamentResults';
import {
  fetchH2hDoc,
  H2hDoc,
  H2H_RECENT_LIMIT,
  sharedTournamentPlacements,
  winsForPlayer,
} from '../../utils/h2h';
import {
  sessionPairRowsFromAgg,
  sessionPlayerRow,
} from '../../utils/sessionStats';
import { fetchUserProfilesByIds, friendIdsKey } from '../../utils/userProfiles';
import { appendThrows180, count180s, existingThrows180 } from '../../utils/throws180';
import { Button } from '../ui/Button';

export type StatsTab = 'overview' | 'h2h' | 'tournaments' | 'sessions';

interface StatsScreenProps {
  onViewFriendStats?: (friendProfile: any) => void;
  activeTab?: StatsTab;
  onTabChange?: (tab: StatsTab) => void;
  h2hPlayer1?: string;
  h2hPlayer2?: string;
  onH2hPlayersChange?: (player1: string, player2: string) => void;
}

export const StatsScreen: React.FC<StatsScreenProps> = ({
  onViewFriendStats,
  activeTab: controlledTab,
  onTabChange,
  h2hPlayer1: controlledH2hPlayer1,
  h2hPlayer2: controlledH2hPlayer2,
  onH2hPlayersChange,
}) => {
  const {
    tournamentHistory,
    sessionHistory,
    createSession,
    finishSession,
    activeSession,
    ensureHistoriesLoaded,
  } = useGame();
  const { userProfile } = useAuth();
  const { isDarkMode } = useTheme();

  const chartColors = {
    tick: isDarkMode ? '#94a3b8' : '#64748b',
    cursor: isDarkMode ? '#1e293b' : '#f1f5f9',
    barDisabled: isDarkMode ? '#334155' : '#e2e8f0',
    tooltipBg: isDarkMode ? '#1e293b' : '#ffffff',
    tooltipBorder: isDarkMode ? '#334155' : '#e2e8f0',
    tooltipTitle: isDarkMode ? '#ffffff' : '#0f172a',
    tooltipMuted: isDarkMode ? '#94a3b8' : '#64748b',
  };
  const [internalTab, setInternalTab] = useState<StatsTab>('overview');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: StatsTab) => {
    onTabChange?.(tab);
    if (controlledTab === undefined) setInternalTab(tab);
  };

  // Load heavy history only for the tab that needs it (overview uses aggregates).
  // H2H recent encounters use a dedicated pair query — not global matchHistory.
  useEffect(() => {
    if (activeTab === 'tournaments') {
      void ensureHistoriesLoaded({ tournaments: true });
    } else if (activeTab === 'sessions') {
      // Don't force on empty — a real empty list is valid; failed loads reset the ref.
      void ensureHistoriesLoaded({ sessions: true });
    }
  }, [activeTab, ensureHistoriesLoaded]);
  const [friendProfiles, setFriendProfiles] = useState<any[]>([]);
  const [expandedTournamentId, setExpandedTournamentId] = useState<string | null>(null);
  const [recentTournamentDocs, setRecentTournamentDocs] = useState<Tournament[]>([]);
  const [h2hDoc, setH2hDoc] = useState<H2hDoc | null>(null);
  const [h2hDocLoading, setH2hDocLoading] = useState(false);
  /** Overview: x01 H2H vs each friend, keyed by friend uid */
  const [friendH2hById, setFriendH2hById] = useState<Record<string, H2hDoc | null>>({});
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessionH2hFilterPlayerId, setSessionH2hFilterPlayerId] = useState<string | null>(null);
  const [isCreateSessionOpen, setIsCreateSessionOpen] = useState(false);
  const [createSessionSelectedIds, setCreateSessionSelectedIds] = useState<string[]>([]);
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const [medalTooltipVisible, setMedalTooltipVisible] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [showCricketCharts, setShowCricketCharts] = useState(false);
  const [showBotStats, setShowBotStats] = useState(false);
  const [pubCounterTournamentsOnly, setPubCounterTournamentsOnly] = useState(false);
  const [confirmAdd180Open, setConfirmAdd180Open] = useState(false);
  const [adding180, setAdding180] = useState(false);
  const [tournamentYearFilter, setTournamentYearFilter] = useState<'all' | number>(() => new Date().getFullYear());
  const [x01TableSort, setX01TableSort] = useState<{ key: 'all' | number; dir: 'desc' | 'asc' }>({
    key: 'all',
    dir: 'desc',
  });
  // Wins/Losses chart: months within a selected year (from wlByMonth)
  const [winsLossesSelectedYear, setWinsLossesSelectedYear] = useState<number>(() => new Date().getFullYear());

  // Head to Head State (controlled from App when provided, so it survives tab/nav changes)
  const [internalH2hPlayer1, setInternalH2hPlayer1] = useState<string>('');
  const [internalH2hPlayer2, setInternalH2hPlayer2] = useState<string>('');
  const h2hPlayer1 = controlledH2hPlayer1 ?? internalH2hPlayer1;
  const h2hPlayer2 = controlledH2hPlayer2 ?? internalH2hPlayer2;
  const setH2hPlayer1 = (id: string) => {
    onH2hPlayersChange?.(id, h2hPlayer2);
    if (controlledH2hPlayer1 === undefined) setInternalH2hPlayer1(id);
  };
  const setH2hPlayer2 = (id: string) => {
    onH2hPlayersChange?.(h2hPlayer1, id);
    if (controlledH2hPlayer2 === undefined) setInternalH2hPlayer2(id);
  };

  const activeFriendIdsKey = friendIdsKey(userProfile?.friends, 'active');

  useEffect(() => {
    const fetchFriendProfiles = async () => {
      if (!activeFriendIdsKey) {
        setFriendProfiles([]);
        return;
      }
      const profiles = await fetchUserProfilesByIds(activeFriendIdsKey.split(','));
      setFriendProfiles(profiles as any[]);
    };

    fetchFriendProfiles();
  }, [activeFriendIdsKey]);

  // Last 5 finished tournaments (full docs) for the expand/standings list.
  // Prefer IDs from tournamentResults so the list works without loading the whole collection.
  useEffect(() => {
    if (activeTab !== 'tournaments' || !userProfile?.id) return;

    let cancelled = false;
    const filterOpts = {
      year: tournamentYearFilter,
      pubCounterOnly: pubCounterTournamentsOnly,
    };

    const loadRecent = async () => {
      const idsFromResults = tournamentResultSeries(userProfile.tournamentResults, filterOpts)
        .slice()
        .reverse()
        .slice(0, 5)
        .map((r) => r.tournamentId);

      if (idsFromResults.length === 0) {
        const fallback = [...tournamentHistory]
          .filter((t) => {
            if (t.status !== 'finished') return false;
            if (!t.playerIds.includes(userProfile.id)) return false;
            if (pubCounterTournamentsOnly && !t.winnerOnly) return false;
            if (tournamentYearFilter !== 'all') {
              const year = new Date(t.dateFinished ?? t.dateCreated).getFullYear();
              if (year !== tournamentYearFilter) return false;
            }
            return true;
          })
          .sort(
            (a, b) =>
              new Date(b.dateFinished ?? b.dateCreated).getTime() -
              new Date(a.dateFinished ?? a.dateCreated).getTime()
          )
          .slice(0, 5);
        if (!cancelled) setRecentTournamentDocs(fallback);
        return;
      }

      try {
        const snaps = await Promise.all(
          idsFromResults.map((id) => getDoc(doc(db, 'tournaments', id)))
        );
        const byId = new Map(
          snaps
            .filter((s) => s.exists())
            .map((s) => [s.id, { id: s.id, ...s.data() } as Tournament])
        );
        const ordered = idsFromResults
          .map((id) => byId.get(id))
          .filter((t): t is Tournament => !!t);
        if (!cancelled) setRecentTournamentDocs(ordered);
      } catch (e) {
        console.error('Failed to load recent tournaments:', e);
        if (!cancelled) setRecentTournamentDocs([]);
      }
    };

    void loadRecent();
    return () => {
      cancelled = true;
    };
  }, [
    activeTab,
    userProfile?.id,
    userProfile?.tournamentResults,
    tournamentYearFilter,
    pubCounterTournamentsOnly,
    tournamentHistory,
  ]);

  // H2H tab: one aggregate doc (wins + last 5 encounters embedded — no match scans)
  useEffect(() => {
    if (!h2hPlayer1 || !h2hPlayer2 || h2hPlayer1 === h2hPlayer2) {
      setH2hDoc(null);
      return;
    }
    let cancelled = false;
    setH2hDocLoading(true);
    fetchH2hDoc(h2hPlayer1, h2hPlayer2)
      .then((docData) => {
        if (!cancelled) setH2hDoc(docData);
      })
      .catch((e) => {
        console.error('Failed to load h2h doc:', e);
        if (!cancelled) setH2hDoc(null);
      })
      .finally(() => {
        if (!cancelled) setH2hDocLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [h2hPlayer1, h2hPlayer2]);

  // Overview friend matchup cards: fetch h2h/{me_friend} for each active friend
  useEffect(() => {
    if (!userProfile?.id || friendProfiles.length === 0) {
      setFriendH2hById({});
      return;
    }
    let cancelled = false;
    const myId = userProfile.id;
    Promise.all(
      friendProfiles.map(async (friend) => {
        const docData = await fetchH2hDoc(myId, friend.id);
        return [friend.id, docData] as const;
      })
    )
      .then((entries) => {
        if (cancelled) return;
        setFriendH2hById(Object.fromEntries(entries));
      })
      .catch((e) => {
        console.error('Failed to load friend h2h docs:', e);
        if (!cancelled) setFriendH2hById({});
      });
    return () => {
      cancelled = true;
    };
  }, [userProfile?.id, friendProfiles]);

  useEffect(() => {
    // Keep chart layout responsive without relying on Recharts internals.
    const mql = window.matchMedia('(max-width: 640px)');
    const onChange = () => setIsMobile(mql.matches);
    onChange();

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }

    // Safari fallback
    // eslint-disable-next-line deprecation/deprecation
    mql.addListener(onChange);
    // eslint-disable-next-line deprecation/deprecation
    return () => mql.removeListener(onChange);
  }, []);

  const allUsers = useMemo(() => {
    if (!userProfile) return [];
    const all = [userProfile, ...friendProfiles];
    return Array.from(new Map(all.map(p => [p.id, p])).values());
  }, [userProfile, friendProfiles]);

  const allUsersAlphabetical = useMemo(() => {
    const currentId = userProfile?.id;
    const others = allUsers
      .filter((u) => u.id !== currentId)
      .sort((a, b) => {
        const nameA = (a.username || a.email || '').toLowerCase();
        const nameB = (b.username || b.email || '').toLowerCase();
        return nameA.localeCompare(nameB);
      });
    const me = currentId ? allUsers.find((u) => u.id === currentId) : null;
    return me ? [me, ...others] : others;
  }, [allUsers, userProfile?.id]);

  const getPlayerName = (id: string) => allUsers.find(u => u.id === id)?.username || 'Unknown';

  const handlePlayerClick = async (playerOrId: any) => {
    let player =
      typeof playerOrId === 'string'
        ? allUsers.find((u) => u.id === playerOrId)
        : playerOrId;

    if ((!player || !player.id) && typeof playerOrId === 'string') {
      try {
        const snap = await getDoc(doc(db, 'users', playerOrId));
        if (snap.exists()) {
          player = { id: snap.id, ...snap.data() };
        }
      } catch (err) {
        console.error('Failed to load player profile', err);
      }
    }

    if (!player?.id) return;
    if (player.id === userProfile?.id) {
      setActiveTab('overview');
      return;
    }
    onViewFriendStats?.(player);
  };

  const MIN_MATCHES_FOR_LEADERBOARD = 15;

  const x01UserStats = useMemo(() => {
    return allUsers.map(user => {
      const { w: wins, l: losses } = sumModeWl(user.wlByMonth, 'x01');
      const games = wins + losses;
      const winPercentage = games > 0 ? (wins / games) * 100 : 0;
      return {
        id: user.id,
        name: user.username || user.email,
        wins,
        games,
        winPercentage,
      };
    })
      .filter((u) => u.games >= MIN_MATCHES_FOR_LEADERBOARD)
      .sort((a, b) => b.winPercentage - a.winPercentage);
  }, [allUsers]);

  const X01_LEADERBOARD_START_YEAR = 2026;
  const x01LeaderboardYears = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years: number[] = [];
    for (let y = X01_LEADERBOARD_START_YEAR; y <= currentYear; y++) {
      years.push(y);
    }
    return years;
  }, []);

  const formatX01WlCell = (wins: number, games: number) => {
    if (games === 0) return null;
    const losses = games - wins;
    const pct = (wins / games) * 100;
    return { record: `${wins}-${losses}`, pctLabel: `${pct.toFixed(1)}%`, pct };
  };

  const x01YearlyTable = useMemo(() => {
    return x01UserStats.map((user) => {
      const profile = allUsers.find((u) => u.id === user.id);
      const byYear: Record<number, { wins: number; games: number }> = {};
      for (const year of x01LeaderboardYears) {
        const { w, l } = sumModeWl(profile?.wlByMonth, 'x01', year);
        byYear[year] = { wins: w, games: w + l };
      }
      return {
        id: user.id,
        name: user.name,
        byYear,
        allTime: { wins: user.wins, games: user.games },
      };
    });
  }, [x01UserStats, allUsers, x01LeaderboardYears]);

  const sortedX01YearlyTable = useMemo(() => {
    const getStats = (row: (typeof x01YearlyTable)[number]) =>
      x01TableSort.key === 'all' ? row.allTime : row.byYear[x01TableSort.key];
    const getPct = (row: (typeof x01YearlyTable)[number]) => {
      const s = getStats(row);
      return s.games > 0 ? (s.wins / s.games) * 100 : null;
    };
    return [...x01YearlyTable].sort((a, b) => {
      const aPct = getPct(a);
      const bPct = getPct(b);
      if (aPct == null && bPct == null) return a.name.localeCompare(b.name);
      if (aPct == null) return 1;
      if (bPct == null) return -1;
      if (bPct !== aPct) {
        return x01TableSort.dir === 'desc' ? bPct - aPct : aPct - bPct;
      }
      return a.name.localeCompare(b.name);
    });
  }, [x01YearlyTable, x01TableSort]);

  const handleX01TableSort = (key: 'all' | number) => {
    setX01TableSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: 'desc' }
    );
  };

  const cricketUserStats = useMemo(() => {
    return allUsers.map(user => {
      const { w: wins, l: losses } = sumModeWl(user.wlByMonth, 'cricket');
      const games = wins + losses;
      const winPercentage = games > 0 ? (wins / games) * 100 : 0;
      return {
        id: user.id,
        name: user.username || user.email,
        wins,
        games,
        winPercentage,
      };
    }).sort((a, b) => b.winPercentage - a.winPercentage);
  }, [allUsers]);

  const friendMatchupStats = useMemo(() => {
    if (!userProfile?.id || friendProfiles.length === 0) return [];
    const myId = userProfile.id;
    return friendProfiles
      .map((friend) => {
        const docData = friendH2hById[friend.id];
        const mine = winsForPlayer(docData, myId, 'x01');
        const theirs = winsForPlayer(docData, friend.id, 'x01');
        const games = mine.total + theirs.total;
        const wins = mine.total;
        const losses = theirs.total;
        const winPercentage = games > 0 ? (wins / games) * 100 : 0;
        return {
          id: friend.id,
          name: friend.username || friend.email || 'Friend',
          games,
          wins,
          losses,
          winPercentage,
        };
      })
      .filter((f) => f.games > 0)
      .sort((a, b) => b.games - a.games || b.winPercentage - a.winPercentage);
  }, [userProfile?.id, friendProfiles, friendH2hById]);

  const tournamentStats = useMemo(() => {
    if (!userProfile) return [];
    const filterOpts = {
      year: tournamentYearFilter,
      pubCounterOnly: pubCounterTournamentsOnly,
    };
    const stats = allUsers.map((user) => {
      const summary = summarizeTournamentResults(user.tournamentResults, filterOpts);
      return {
        id: user.id,
        name: user.username || user.email,
        tournamentsPlayed: summary.tournamentsPlayed,
        podiums: {
          first: summary.first,
          second: summary.second,
          third: summary.third,
        },
        medalPoints: summary.medalPoints,
        medalIndex: summary.medalIndex,
      };
    }).filter(
      (s) => s.podiums.first > 0 || s.podiums.second > 0 || s.podiums.third > 0
    );

    return stats.sort((a, b) => {
      if (b.medalPoints !== a.medalPoints) {
        return b.medalPoints - a.medalPoints;
      }
      if (b.medalIndex !== a.medalIndex) {
        return b.medalIndex - a.medalIndex;
      }
      if (b.podiums.first !== a.podiums.first) {
        return b.podiums.first - a.podiums.first;
      }
      if (b.podiums.second !== a.podiums.second) {
        return b.podiums.second - a.podiums.second;
      }
      if (b.podiums.third !== a.podiums.third) {
        return b.podiums.third - a.podiums.third;
      }
      return a.name.localeCompare(b.name);
    });
  }, [allUsers, userProfile, pubCounterTournamentsOnly, tournamentYearFilter]);


  const RADIAN = Math.PI / 180;
  const renderCustomizedLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, value, name }: any) => {
    const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);
    const color = name === 'Wins' ? '#16a34a' : '#ef4444';

    return (
        <text x={x} y={y} fill={color} textAnchor="middle" dominantBaseline="central" className="text-xs font-bold">
            {value}
        </text>
    );
  };

  const getWinPctDomainMax = (stats: { winPercentage: number }[]) => {
    if (!stats.length) return 100;
    const maxPct = Math.max(...stats.map(s => s.winPercentage));
    if (maxPct <= 0) return 100;
    const roundedUp = Math.ceil(maxPct / 10) * 10; // e.g. 66 -> 70
    return Math.min(100, roundedUp);
  };

  const getTurnScoreForSummary = (turn: any) =>
    turn.hits.reduce(
      (sum: number, hit: any) => sum + hit.value * hit.multiplier,
      0
    );

  const computeMatch12DartAverage = (
    match: any,
    playerId: string
  ): number | null => {
    if (!match.history || match.mode === GameMode.CRICKET) return null;
    const playerTurnsNewestFirst = match.history.filter(
      (t: any) => t.playerId === playerId
    );
    if (!playerTurnsNewestFirst.length) return null;

    const turnsOldestFirst = [...playerTurnsNewestFirst].reverse();
    const checkoutMode = match.checkoutMode ?? 'Any';
    const effectiveScores = turnsOldestFirst.map((turn: any) => {
      const bust =
        !!turn.isBust ||
        checkX01Bust(turn.startScore ?? 0, turn.hits ?? [], checkoutMode);
      return bust ? 0 : getTurnScoreForSummary(turn);
    });

    const scores12 = effectiveScores.slice(
      0,
      Math.min(effectiveScores.length, 4)
    );

    if (!scores12.length) return null;

    const total = scores12.reduce((sum, s) => sum + s, 0);
    return total / scores12.length;
  };


  const botRecords = useMemo(
    () => botStatsToSortedRecords(userProfile?.botStats),
    [userProfile?.botStats]
  );

  useEffect(() => {
    setSessionH2hFilterPlayerId(null);
  }, [selectedSessionId]);

  const renderTabs = () => (
    <div className="flex gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg mb-6">
        <button 
            onClick={() => setActiveTab('overview')}
            title="Overview"
            className={`flex-1 flex items-center justify-center py-3 rounded-md transition-all ${activeTab === 'overview' ? 'bg-white dark:bg-slate-700 shadow text-green-700 dark:text-green-400' : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'}`}
        >
            <BarChart3 size={22} />
        </button>
        <button 
            onClick={() => setActiveTab('h2h')}
            title="Head-to-Head"
            className={`flex-1 flex items-center justify-center py-3 rounded-md transition-all ${activeTab === 'h2h' ? 'bg-white dark:bg-slate-700 shadow text-green-700 dark:text-green-400' : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'}`}
        >
            <Swords size={22} />
        </button>
        <button
            onClick={() => setActiveTab('sessions')}
            title="Sessions"
            className={`flex-1 flex items-center justify-center py-3 rounded-md transition-all ${activeTab === 'sessions' ? 'bg-white dark:bg-slate-700 shadow text-green-700 dark:text-green-400' : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'}`}
        >
            <Users size={22} />
        </button>
        <button
            onClick={() => setActiveTab('tournaments')}
            title="Tournaments"
            className={`flex-1 flex items-center justify-center py-3 rounded-md transition-all ${activeTab === 'tournaments' ? 'bg-white dark:bg-slate-700 shadow text-green-700 dark:text-green-400' : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'}`}
        >
            <Trophy size={22} />
        </button>
    </div>
  );

  const renderOverview = () => {
    const currentUser = userProfile;
    if (!currentUser) return null;

    // Use profile x01Matches12DartCount — scoped matchHistory is incomplete for friends.
    const averagesData = allUsers
      .map((user) => {
        const games =
          typeof user.x01Matches12DartCount === 'number' ? user.x01Matches12DartCount : 0;
        return {
          name: user.username || user.email,
          overall12: typeof user.overall12DartAvg === 'number' ? user.overall12DartAvg : undefined,
          games,
        };
      })
      .filter((d) => d.overall12 != null && d.games >= MIN_MATCHES_FOR_LEADERBOARD)
      .sort((a, b) => {
        const aVal = a.overall12 ?? 0;
        const bVal = b.overall12 ?? 0;
        return bVal - aVal;
      });

    const showAveragesChart = averagesData.length > 0;

    // Make sure all player names are visible on the Y axis.
    const averagesYAxisWidth = (() => {
      const longest = averagesData.reduce((m, d) => Math.max(m, d.name?.length ?? 0), 0);
      // Approximate character width in pixels for 11-12px font.
      const estimated = 18 + longest * 7;
      return Math.min(240, Math.max(65, estimated));
    })();

    // X01 / Cricket W–L from aggregated user doc (not full match history)
    const x01Wl = sumModeWl(currentUser.wlByMonth, 'x01');
    const x01Wins = x01Wl.w;
    const x01Games = x01Wl.w + x01Wl.l;
    const x01PieData = x01Games > 0 ? [
        { name: 'Wins', value: x01Wins },
        { name: 'Losses', value: x01Wl.l }
    ] : [];

    const cricketWl = sumModeWl(currentUser.wlByMonth, 'cricket');
    const cricketWins = cricketWl.w;
    const cricketGames = cricketWl.w + cricketWl.l;
    const cricketPieData = cricketGames > 0 ? [
        { name: 'Wins', value: cricketWins },
        { name: 'Losses', value: cricketWl.l }
    ] : [];

    const leaderboard180 = allUsers
      .map((u) => ({
        id: u.id,
        name: u.username || u.email,
        counter180: count180s(u),
      }))
      .filter((p) => p.counter180 >= 1)
      .sort((a, b) => {
        if (b.counter180 !== a.counter180) return b.counter180 - a.counter180;
        return a.name.localeCompare(b.name);
      });

    const yearsWithData = (() => {
      const set = new Set<number>();
      Object.keys(currentUser.wlByMonth || {}).forEach((y) => {
        const n = parseInt(y, 10);
        if (!Number.isNaN(n)) set.add(n);
      });
      return Array.from(set.values()).sort((a, b) => a - b);
    })();

    const fallbackYear = yearsWithData.length ? yearsWithData[yearsWithData.length - 1] : winsLossesSelectedYear;
    const selectedYear = yearsWithData.includes(winsLossesSelectedYear) ? winsLossesSelectedYear : fallbackYear;

    const monthsInSelectedYear = monthlyWlForYear(currentUser.wlByMonth, 'x01', selectedYear).map(
      (m) => {
        const monthStart = new Date(selectedYear, m.monthIndex, 1, 0, 0, 0, 0);
        return {
          label: monthStart.toLocaleDateString(undefined, { month: 'short' }),
          wins: m.wins,
          losses: m.losses,
          monthStartTs: monthStart.getTime(),
        };
      }
    );

    const barData = monthsInSelectedYear;

    const barTotals = barData.reduce(
      (acc: { wins: number; losses: number }, d: any) => ({
        wins: acc.wins + (typeof d?.wins === 'number' ? d.wins : 0),
        losses: acc.losses + (typeof d?.losses === 'number' ? d.losses : 0),
      }),
      { wins: 0, losses: 0 }
    );
    const winRatePercent =
      barTotals.wins + barTotals.losses > 0
        ? (barTotals.wins / (barTotals.wins + barTotals.losses)) * 100
        : 0;

    const lineData = barData.map((d: any) => ({
      ...d,
      // Win rate = wins / (wins + losses)
      winLossRatio: d.wins + d.losses > 0 ? d.wins / (d.wins + d.losses) : 0,
    }));

    return (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 flex flex-col">
                    <div className="grid md:grid-cols-2 gap-6">
                    <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <h3 className="text-lg font-semibold mb-4 text-slate-700 dark:text-slate-200">Your X01 Averages &amp; Records</h3>
            <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                    {/* Paired avg cards — best (amber) + overall (blue) */}
                    {[
                        { label: '9-dart Average', best: currentUser.best9DartAvg, overall: currentUser.overall9DartAvg },
                        { label: '12-dart Average', best: currentUser.best12DartAvg, overall: currentUser.overall12DartAvg },
                    ].map(({ label, best, overall }) => (
                        <div key={label} className="bg-slate-50 dark:bg-slate-800 rounded-lg p-4 space-y-2">
                            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <div className="text-xl md:text-2xl font-bold font-mono text-amber-500">{best != null ? best.toFixed(1) : '—'}</div>
                                    <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Best</div>
                                </div>
                                <div>
                                    <div className="text-xl md:text-2xl font-bold font-mono text-blue-500">{overall != null ? overall.toFixed(1) : '—'}</div>
                                    <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Overall</div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Single-value record cards */}
                <div className="grid grid-cols-2 gap-3">
                    {[
                        { label: 'Highest Checkout', value: currentUser.allTimeHighestCheckout },
                        { label: 'Current Streak', value: currentUser.currentWinStreak },
                        { label: 'Best Streak', value: currentUser.bestWinStreak },
                    ].map(({ label, value }) => (
                        <div key={label} className="bg-slate-50 dark:bg-slate-800 rounded-lg p-4">
                            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 whitespace-nowrap">{label}</div>
                            <div className="text-xl md:text-2xl font-bold font-mono text-green-600">{value ?? '—'}</div>
                        </div>
                    ))}
                    <div className="bg-slate-50 dark:bg-slate-800 rounded-lg p-4 flex items-center justify-between gap-3">
                        <div>
                            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">180s</div>
                            <div className="text-xl md:text-2xl font-bold font-mono text-green-600">
                                {count180s(currentUser)}
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setConfirmAdd180Open(true)}
                            className="w-10 h-10 shrink-0 rounded-full bg-green-600 text-white flex items-center justify-center hover:bg-green-700 transition-colors"
                            title="Add a 180"
                            aria-label="Add a 180"
                        >
                            <Plus size={20} />
                        </button>
                    </div>
                </div>
            </div>
        </div>
        <div className="order-2 grid md:grid-cols-1 gap-6">
            <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center">
                <h3 className="text-lg font-semibold mb-6 text-slate-700 dark:text-slate-200">Your X01 Record ({x01Wins} - {x01Games - x01Wins})</h3>
                <div className="h-64 w-full">
                    {x01PieData.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie data={x01PieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={60} outerRadius={90} labelLine={false} label={renderCustomizedLabel} strokeWidth={0}>
                                    <Cell key="cell-wins" fill="transparent" stroke="#16a34a" strokeWidth={3} />
                                    <Cell key="cell-losses" fill="transparent" stroke="#ef4444" strokeWidth={3} />
                                </Pie>
                                <Tooltip contentStyle={{ backgroundColor: chartColors.tooltipBg, borderColor: chartColors.tooltipBorder }} labelStyle={{ color: chartColors.tooltipTitle }} itemStyle={{ color: chartColors.tooltipTitle }} />
                                <Legend verticalAlign="bottom" height={36}/>
                            </PieChart>
                        </ResponsiveContainer>
                    ) : (
                        <div className="flex h-full items-center justify-center text-slate-400 dark:text-slate-500">No X01 games played yet</div>
                    )}
                </div>
            </div>
        </div>
        </div>
        <div className="order-4 grid md:grid-cols-1 gap-6">
            <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                <h3 className="text-lg font-semibold mb-6 text-slate-700 dark:text-slate-200 text-center">X01 Wins Leaderboard</h3>
                {sortedX01YearlyTable.length > 0 && (
                  <div className="overflow-x-auto mb-6 -mx-6 px-6 [scrollbar-width:thin]">
                    <table className="w-max min-w-full text-xs sm:text-sm border-separate border-spacing-0">
                      <thead>
                        <tr className="text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                          <th className="sticky left-0 z-20 bg-slate-50 dark:bg-slate-800 px-2 py-2 sm:px-3 text-left shadow-[2px_0_4px_-2px_rgba(0,0,0,0.15)]">
                            Player
                          </th>
                          {x01LeaderboardYears.map((year) => {
                            const isActive = x01TableSort.key === year;
                            return (
                              <th key={year} className="px-3 py-2 sm:px-4 text-center whitespace-nowrap min-w-[4.75rem]">
                                <button
                                  type="button"
                                  onClick={() => handleX01TableSort(year)}
                                  className={`inline-flex items-center justify-center gap-0.5 transition-colors ${
                                    isActive
                                      ? 'text-green-700 dark:text-green-400 font-semibold'
                                      : 'hover:text-slate-700 dark:hover:text-slate-200'
                                  }`}
                                >
                                  {year}
                                  {isActive ? (
                                    <span className="text-[0.65rem]" aria-hidden>
                                      {x01TableSort.dir === 'desc' ? '▼' : '▲'}
                                    </span>
                                  ) : null}
                                </button>
                              </th>
                            );
                          })}
                          <th className="px-3 py-2 sm:px-4 text-center whitespace-nowrap min-w-[4.75rem]">
                            <button
                              type="button"
                              onClick={() => handleX01TableSort('all')}
                              className={`inline-flex items-center justify-center gap-0.5 transition-colors ${
                                x01TableSort.key === 'all'
                                  ? 'text-green-700 dark:text-green-400 font-semibold'
                                  : 'hover:text-slate-700 dark:hover:text-slate-200'
                              }`}
                            >
                              All Time
                              {x01TableSort.key === 'all' ? (
                                <span className="text-[0.65rem]" aria-hidden>
                                  {x01TableSort.dir === 'desc' ? '▼' : '▲'}
                                </span>
                              ) : null}
                            </button>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedX01YearlyTable.map((row) => {
                          const renderWlCell = (
                            cell: ReturnType<typeof formatX01WlCell>,
                            key?: string | number,
                            emphasize = false
                          ) => (
                            <td
                              key={key}
                              className={`px-3 py-3 sm:px-4 sm:py-3.5 text-center font-mono tabular-nums whitespace-nowrap min-w-[4.75rem] ${
                                !cell
                                  ? 'text-slate-300 dark:text-slate-600'
                                  : cell.pct >= 50
                                    ? 'text-green-600 dark:text-green-400'
                                    : 'text-red-500 dark:text-red-400'
                              }`}
                            >
                              {cell ? (
                                <div className="leading-tight">
                                  <div className={`text-sm sm:text-base ${emphasize ? 'font-bold' : 'font-semibold'}`}>
                                    {cell.pctLabel}
                                  </div>
                                  <div className="text-[0.65rem] sm:text-[0.7rem] text-slate-500 dark:text-slate-400 font-normal">
                                    {cell.record}
                                  </div>
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                          );
                          return (
                          <tr
                            key={row.id}
                            className={`border-b border-slate-50 dark:border-slate-800 last:border-0 ${row.id === userProfile?.id ? 'bg-green-50 dark:bg-green-900/20' : ''}`}
                          >
                            <td className={`sticky left-0 z-10 px-2 py-3 sm:px-3 sm:py-3.5 font-medium text-slate-800 dark:text-slate-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.15)] ${row.id === userProfile?.id ? 'bg-green-50 dark:bg-green-900/20' : 'bg-white dark:bg-slate-900'}`}>
                              <button
                                type="button"
                                onClick={() => handlePlayerClick(row.id)}
                                className="truncate block max-w-[5.5rem] sm:max-w-[9rem] hover:text-green-600 dark:hover:text-green-400 transition-colors text-left"
                              >
                                {row.name}
                              </button>
                            </td>
                            {x01LeaderboardYears.map((year) =>
                              renderWlCell(formatX01WlCell(row.byYear[year].wins, row.byYear[year].games), year)
                            )}
                            {renderWlCell(formatX01WlCell(row.allTime.wins, row.allTime.games), 'all-time', true)}
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
            </div>
            {false && (
              <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                  <h3 className="text-lg font-semibold mb-6 text-slate-700 dark:text-slate-200 text-center">Cricket Wins Leaderboard</h3>
                  <div className="h-64 w-full">
                      {cricketUserStats.length > 0 && cricketUserStats.some(d => d.games > 0) ? (
                          <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={cricketUserStats} layout="vertical" margin={{ top: 5, right: 20, left: 20, bottom: 5 }}>
                                  <XAxis type="number" domain={[0, getWinPctDomainMax(cricketUserStats)]} tickFormatter={(tick) => `${tick}%`} axisLine={false} tickLine={false} tick={{fontSize: 12, fill: chartColors.tick}} />
                                  <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={{fontSize: 12, fill: chartColors.tick}} width={80} />
                                  <Tooltip
                                      cursor={{fill: chartColors.cursor}}
                                      content={({ active, payload }) => {
                                          if (!active || !payload?.length) return null;
                                          const d = payload[0].payload;
                                          return (
                                              <div style={{ backgroundColor: chartColors.tooltipBg, borderColor: chartColors.tooltipBorder, color: chartColors.tooltipTitle }} className="border rounded-lg shadow-md px-3 py-2 text-sm">
                                                  <p className="font-bold mb-1">{d.name}</p>
                                                  <p className="text-green-500">Wins: <span className="font-bold">{d.wins}</span></p>
                                                  <p className="text-red-400">Losses: <span className="font-bold">{d.games - d.wins}</span></p>
                                                  <p style={{ color: chartColors.tooltipMuted }}>Win rate: <span className="font-bold">{d.winPercentage.toFixed(1)}%</span></p>
                                              </div>
                                          );
                                      }}
                                  />
                                  <Bar dataKey="winPercentage" name="Win %" fill="transparent" radius={[0, 4, 4, 0]} strokeWidth={2}>
                                    {cricketUserStats.map((entry, index) => (
                                        <Cell
                                            key={`cell-${index}`}
                                            fill="transparent"
                                            stroke={entry.games === 0 ? chartColors.barDisabled : entry.winPercentage >= 50 ? '#16a34a' : '#ef4444'}
                                            strokeWidth={2}
                                        />
                                    ))}
                                    <LabelList
                                      dataKey="winPercentage"
                                      position="insideRight"
                                      formatter={(value) =>
                                        typeof value === 'number' ? `${value.toFixed(1)}%` : ''
                                      }
                                      content={(props: any) => {
                                        const { x, y, width, value, index, height } = props;
                                        const entry = cricketUserStats[index];
                                        const color = entry.games === 0
                                          ? chartColors.barDisabled
                                          : entry.winPercentage >= 50
                                            ? '#16a34a'
                                            : '#ef4444';
                                        if (typeof value !== 'number') return null;
                                        // For 0% bars, draw the label just to the right of the Y axis
                                        if (value <= 0) {
                                          const zeroX = (x ?? 0) + 4;
                                          const zeroY = (y ?? 0) + (height ?? 0) / 2;
                                          return (
                                            <text
                                              x={zeroX}
                                              y={zeroY}
                                              fill={chartColors.barDisabled}
                                              textAnchor="start"
                                              dominantBaseline="middle"
                                              fontSize={11}
                                              fontWeight={600}
                                            >
                                              0.0%
                                            </text>
                                          );
                                        }
                                        const labelX = (x ?? 0) + (width ?? 0) - 4;
                                        const labelY = (y ?? 0) + (height ?? 0) / 2;
                                        return (
                                          <text
                                            x={labelX}
                                            y={labelY}
                                            fill={color}
                                            textAnchor="end"
                                            dominantBaseline="middle"
                                            fontSize={11}
                                            fontWeight={600}
                                          >
                                            {value.toFixed(1)}%
                                          </text>
                                        );
                                      }}
                                    />
                                  </Bar>
                              </BarChart>
                          </ResponsiveContainer>
                      ) : (
                          <div className="flex h-full items-center justify-center text-slate-400 dark:text-slate-500">No Cricket matches played yet</div>
                      )}
                  </div>
              </div>
            )}
        </div>

        {barData.length > 0 && (
          <div className="order-3 bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <div className="flex items-center justify-end gap-2 mb-3">
              {yearsWithData.length > 1 ? (
                yearsWithData.map((year) => (
                  <button
                    key={year}
                    type="button"
                    onClick={() => setWinsLossesSelectedYear(year)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                      selectedYear === year
                        ? 'bg-white dark:bg-slate-800 text-green-700 dark:text-green-300 border border-slate-200 dark:border-slate-700'
                        : 'text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    {year}
                  </button>
                ))
              ) : (
                <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">{selectedYear}</div>
              )}
            </div>

            <h3 className="text-lg font-semibold mb-4 text-slate-700 dark:text-slate-200 text-center">
              Your Wins vs Losses
            </h3>
            <div className="text-sm font-semibold text-slate-600 dark:text-slate-300 text-center mb-4">
              {selectedYear}{' '}
              <span className="text-green-500">{barTotals.wins}</span>
              <span className="text-slate-600 dark:text-slate-300"> vs </span>
              <span className="text-red-400">{barTotals.losses}</span>
              <span className="text-slate-600 dark:text-slate-300"> {'('}</span>
              <span className="text-slate-900 dark:text-slate-100 font-bold">
                {winRatePercent.toFixed(1)}%
              </span>
              <span className="text-slate-600 dark:text-slate-300">{')'}</span>
            </div>
            <div className="h-72 w-full -mx-2 sm:mx-0">
              <ResponsiveContainer
                width="100%"
                height="100%"
                className="focus:outline-none focus-visible:outline-none"
              >
                <BarChart
                  data={barData}
                  margin={{ top: 10, right: 16, left: 0, bottom: 8 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDarkMode ? '#1f2937' : '#e5e7eb'}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: chartColors.tick }}
                    interval={Math.max(0, Math.floor(barData.length / 8) - 1)}
                    angle={-20}
                    textAnchor="end"
                    height={44}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: chartColors.tick }}
                    allowDecimals={false}
                    width={40}
                  />
                  <Tooltip
                    cursor={{ fill: chartColors.cursor }}
                    contentStyle={{
                      backgroundColor: chartColors.tooltipBg,
                      borderColor: chartColors.tooltipBorder,
                    }}
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const wins = payload.find((p: any) => p.dataKey === 'wins')?.value as number | undefined;
                      const losses = payload.find((p: any) => p.dataKey === 'losses')?.value as number | undefined;

                      return (
                        <div
                          style={{
                            backgroundColor: chartColors.tooltipBg,
                            borderColor: chartColors.tooltipBorder,
                            color: chartColors.tooltipTitle,
                          }}
                          className="border rounded-lg shadow-md px-3 py-2 text-sm"
                        >
                          <p className="font-bold mb-1">{label}</p>
                          <p className="text-green-500">
                            Wins: <span className="font-bold">{typeof wins === 'number' ? wins : 0}</span>
                          </p>
                          <p className="text-red-400">
                            Losses: <span className="font-bold">{typeof losses === 'number' ? losses : 0}</span>
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Legend />
                  <Bar
                    dataKey="losses"
                    name="Losses"
                    fill="transparent"
                    stroke="#ef4444"
                    strokeWidth={2}
                    stackId={isMobile ? 'winsLosses' : undefined}
                    radius={isMobile ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                  >
                    <LabelList
                      dataKey="losses"
                      position="center"
                      formatter={(value: any) =>
                        typeof value === 'number' && value > 0 ? value : ''
                      }
                      style={{ fill: '#ef4444', fontSize: 11, fontWeight: 700 }}
                    />
                  </Bar>
                  <Bar
                    dataKey="wins"
                    name="Wins"
                    fill="transparent"
                    stroke="#16a34a"
                    strokeWidth={2}
                    stackId={isMobile ? 'winsLosses' : undefined}
                    radius={[4, 4, 0, 0]} // round only the top corners
                  >
                    <LabelList
                      dataKey="wins"
                      position="center"
                      formatter={(value: any) =>
                        typeof value === 'number' && value > 0 ? value : ''
                      }
                      style={{ fill: '#16a34a', fontSize: 11, fontWeight: 700 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="h-56 w-full mt-4 -mx-2 sm:mx-0">
              <ResponsiveContainer
                width="100%"
                height="100%"
                className="focus:outline-none focus-visible:outline-none"
              >
                <LineChart
                  data={lineData}
                  margin={{ top: 10, right: 16, left: 0, bottom: 8 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDarkMode ? '#1f2937' : '#e5e7eb'}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: chartColors.tick }}
                    interval={Math.max(0, Math.floor(lineData.length / 8) - 1)}
                    angle={-20}
                    textAnchor="end"
                    height={44}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: chartColors.tick }}
                    domain={[0, 1]}
                    allowDecimals={false}
                    ticks={[0, 0.25, 0.5, 0.75, 1]}
                    width={50}
                    tickFormatter={(v) => (typeof v === 'number' ? `${(v * 100).toFixed(0)}%` : v)}
                  />
                  {/* Color win-rate banding: red below 50%, green above 50%. */}
                  <ReferenceArea
                    x1="dataMin"
                    x2="dataMax"
                    y1={0}
                    y2={0.5}
                    fill="#ef4444"
                    fillOpacity={0.08}
                  />
                  <ReferenceArea
                    x1="dataMin"
                    x2="dataMax"
                    y1={0.5}
                    y2={1}
                    fill="#22c55e"
                    fillOpacity={0.08}
                  />
                  <ReferenceLine
                    y={0.5}
                    stroke={isDarkMode ? '#64748b' : '#475569'}
                    strokeDasharray="4 4"
                    ifOverflow="extendDomain"
                    label={{ value: '50%', position: 'insideTop', fill: chartColors.tick }}
                  />
                  <Tooltip
                    cursor={{ stroke: chartColors.cursor }}
                    contentStyle={{
                      backgroundColor: chartColors.tooltipBg,
                      borderColor: chartColors.tooltipBorder,
                    }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload as any;
                      const wins = typeof d?.wins === 'number' ? d.wins : 0;
                      const losses = typeof d?.losses === 'number' ? d.losses : 0;

                      const total = wins + losses;
                      const ratioText =
                        total > 0 ? `${(d.winLossRatio * 100).toFixed(1)}%` : '0.0%';

                      return (
                        <div
                          style={{
                            backgroundColor: chartColors.tooltipBg,
                            borderColor: chartColors.tooltipBorder,
                            color: chartColors.tooltipTitle,
                          }}
                          className="border rounded-lg shadow-md px-3 py-2 text-sm"
                        >
                          <p className="font-bold mb-1">{d.label}</p>
                          <p className="text-slate-500">
                            Win rate (W/(W+L)):{' '}
                            <span className="font-bold" style={{ color: chartColors.tooltipTitle }}>
                              {ratioText}
                            </span>
                          </p>
                          <p className="text-green-500">
                            Wins: <span className="font-bold">{wins}</span>
                          </p>
                          <p className="text-red-400">
                            Losses: <span className="font-bold">{losses}</span>
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="winLossRatio"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    dot={{ r: 3, strokeWidth: 1, fill: '#2563eb' }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {showAveragesChart && (
          <div className="order-5 bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <h3 className="text-lg font-semibold mb-4 text-slate-700 dark:text-slate-200 text-center">
              All-time 12-dart Averages
            </h3>

            <div className="h-72 w-full">
              <ResponsiveContainer
                width="100%"
                height="100%"
                className="focus:outline-none focus-visible:outline-none"
              >
                <BarChart
                  data={averagesData}
                  layout="vertical"
                  margin={{ top: 10, right: 16, left: 0, bottom: 8 }}
                >
                  <XAxis
                    type="number"
                    tick={{ fontSize: 12, fill: chartColors.tick }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    tick={{ fontSize: 11, fill: chartColors.tick }}
                    width={averagesYAxisWidth}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                  />
                  <Legend />
                  <Bar
                    dataKey="overall12"
                    name="12-dart average"
                    fill="transparent"
                    stroke="#22c55e"
                    strokeWidth={2}
                    radius={[0, 4, 4, 0]}
                  >
                    <LabelList
                      dataKey="overall12"
                      position="insideRight"
                      formatter={(value) =>
                        typeof value === 'number' ? value.toFixed(1) : ''
                      }
                      style={{ fill: '#16a34a', fontSize: 11, fontWeight: 600 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {friendMatchupStats.length > 0 && (
          <div className="order-6 bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <h3 className="text-lg font-semibold mb-4 text-slate-700 dark:text-slate-200 text-center">
              Vs Friends
            </h3>
            <div className="space-y-2">
              {friendMatchupStats.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-3 rounded-lg px-3 py-3 bg-slate-50 dark:bg-slate-800/50"
                >
                  <button
                    type="button"
                    onClick={() => handlePlayerClick(f.id)}
                    className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100 hover:text-green-600 dark:hover:text-green-400 transition-colors text-left min-w-0"
                  >
                    {f.name}
                  </button>
                  <div className="text-right font-mono tabular-nums shrink-0 leading-tight">
                    <div
                      className={`text-sm sm:text-base font-semibold ${
                        f.winPercentage >= 50
                          ? 'text-green-600 dark:text-green-400'
                          : 'text-red-500 dark:text-red-400'
                      }`}
                    >
                      {f.winPercentage.toFixed(1)}%
                    </div>
                    <div className="text-[0.65rem] sm:text-[0.7rem] text-slate-500 dark:text-slate-400">
                      {f.wins}-{f.losses} · {f.games} matches
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {leaderboard180.length > 0 && (
          <div className="order-7 bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
            <h3 className="text-lg font-semibold mb-4 text-slate-700 dark:text-slate-200 text-center">180s Leaderboard</h3>
            <div className="space-y-2">
              {leaderboard180.map((p, idx) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 ${p.id === currentUser.id ? 'bg-green-50 dark:bg-green-900/20' : 'bg-slate-50 dark:bg-slate-800/50'}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center relative ${p.id === currentUser.id ? 'bg-green-600' : 'bg-slate-200 dark:bg-slate-700'}`}>
                      {idx === 0 && (
                        <Crown
                          size={14}
                          className="absolute -top-1 -right-1 text-yellow-500"
                        />
                      )}
                      <div className="flex flex-col items-center leading-none">
                        <Medal
                          size={18}
                          className={`${
                            p.id === currentUser.id ? 'text-white' : 'text-green-700 dark:text-green-300'
                          }`}
                        />
                        <span className={`text-[10px] font-bold ${p.id === currentUser.id ? 'text-white' : 'text-slate-800 dark:text-slate-100'}`}>180</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePlayerClick(p.id)}
                      className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100 hover:text-green-600 dark:hover:text-green-400 transition-colors text-left"
                    >
                      {p.name}
                    </button>
                  </div>
                  <div className="text-sm font-mono font-bold text-green-700 dark:text-green-300 tabular-nums">x{p.counter180}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="order-8 pt-4">
          <div className="flex items-center justify-between gap-3 px-1 mb-3">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showCricketCharts}
                onChange={(e) => setShowCricketCharts(e.target.checked)}
                className="accent-green-600"
              />
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Cricket charts</span>
            </label>
          </div>

          {showCricketCharts && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center">
                <h3 className="text-lg font-semibold mb-6 text-slate-700 dark:text-slate-200">
                  Your Cricket Record ({cricketWins} - {cricketGames - cricketWins})
                </h3>
                <div className="h-64 w-full">
                  {cricketPieData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={cricketPieData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={90}
                          labelLine={false}
                          label={renderCustomizedLabel}
                          strokeWidth={0}
                        >
                          <Cell key="cell-wins" fill="transparent" stroke="#16a34a" strokeWidth={3} />
                          <Cell key="cell-losses" fill="transparent" stroke="#ef4444" strokeWidth={3} />
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: chartColors.tooltipBg,
                            borderColor: chartColors.tooltipBorder,
                          }}
                          labelStyle={{ color: chartColors.tooltipTitle }}
                          itemStyle={{ color: chartColors.tooltipTitle }}
                        />
                        <Legend verticalAlign="bottom" height={36} />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-slate-400 dark:text-slate-500">
                      No Cricket games played yet
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                <h3 className="text-lg font-semibold mb-6 text-slate-700 dark:text-slate-200 text-center">
                  Cricket Wins Leaderboard
                </h3>
                <div className="h-64 w-full">
                  {cricketUserStats.length > 0 && cricketUserStats.some(d => d.games > 0) ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={cricketUserStats}
                        layout="vertical"
                        margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
                      >
                        <XAxis
                          type="number"
                          domain={[0, getWinPctDomainMax(cricketUserStats)]}
                          tickFormatter={(tick) => `${tick}%`}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 12, fill: chartColors.tick }}
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 12, fill: chartColors.tick }}
                          width={80}
                        />
                        <Tooltip
                          cursor={{ fill: chartColors.cursor }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const d = payload[0].payload;
                            return (
                              <div
                                style={{
                                  backgroundColor: chartColors.tooltipBg,
                                  borderColor: chartColors.tooltipBorder,
                                  color: chartColors.tooltipTitle,
                                }}
                                className="border rounded-lg shadow-md px-3 py-2 text-sm"
                              >
                                <p className="font-bold mb-1">{d.name}</p>
                                <p className="text-green-500">
                                  Wins: <span className="font-bold">{d.wins}</span>
                                </p>
                                <p className="text-red-400">
                                  Losses: <span className="font-bold">{d.games - d.wins}</span>
                                </p>
                                <p style={{ color: chartColors.tooltipMuted }}>
                                  Win rate: <span className="font-bold">{d.winPercentage.toFixed(1)}%</span>
                                </p>
                              </div>
                            );
                          }}
                        />
                        <Bar
                          dataKey="winPercentage"
                          name="Win %"
                          fill="transparent"
                          radius={[0, 4, 4, 0]}
                          strokeWidth={2}
                        >
                          {cricketUserStats.map((entry, index) => (
                            <Cell
                              key={`cell-${index}`}
                              fill="transparent"
                              stroke={
                                entry.games === 0
                                  ? chartColors.barDisabled
                                  : entry.winPercentage >= 50
                                    ? '#16a34a'
                                    : '#ef4444'
                              }
                              strokeWidth={2}
                            />
                          ))}
                          <LabelList
                            dataKey="winPercentage"
                            position="insideRight"
                            formatter={(value) =>
                              typeof value === 'number' ? `${value.toFixed(1)}%` : ''
                            }
                            content={(props: any) => {
                              const { x, y, width, value, index, height } = props;
                              const entry = cricketUserStats[index];
                              const color =
                                entry.games === 0
                                  ? chartColors.barDisabled
                                  : entry.winPercentage >= 50
                                    ? '#16a34a'
                                    : '#ef4444';
                              if (typeof value !== 'number') return null;
                              if (value <= 0) {
                                const zeroX = (x ?? 0) + 4;
                                const zeroY = (y ?? 0) + (height ?? 0) / 2;
                                return (
                                  <text
                                    x={zeroX}
                                    y={zeroY}
                                    fill={chartColors.barDisabled}
                                    textAnchor="start"
                                    dominantBaseline="middle"
                                    fontSize={11}
                                    fontWeight={600}
                                  >
                                    0.0%
                                  </text>
                                );
                              }
                              const labelX = (x ?? 0) + (width ?? 0) - 4;
                              const labelY = (y ?? 0) + (height ?? 0) / 2;
                              return (
                                <text
                                  x={labelX}
                                  y={labelY}
                                  fill={color}
                                  textAnchor="end"
                                  dominantBaseline="middle"
                                  fontSize={11}
                                  fontWeight={600}
                                >
                                  {value.toFixed(1)}%
                                </text>
                              );
                            }}
                          />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-slate-400 dark:text-slate-500">
                      No Cricket matches played yet
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="order-9 pt-4">
          <div className="flex items-center justify-between gap-3 px-1 mb-3">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showBotStats}
                onChange={(e) => setShowBotStats(e.target.checked)}
                className="accent-green-600"
              />
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Bot stats</span>
            </label>
          </div>

          {showBotStats && (() => {
            const youLabel = currentUser.username || 'You';
            return (
              <div className="space-y-4">
                <div className="text-center mb-1">
                  <h3 className="text-lg font-semibold text-slate-700 dark:text-slate-200">Vs Bot</h3>
                  <p className="text-sm text-slate-400 dark:text-slate-500">
                    All-time record against each bot you have played
                  </p>
                </div>

                {botRecords.length === 0 ? (
                  <p className="text-slate-400 italic text-center py-10">No bot matches yet.</p>
                ) : (
                  <ul className="space-y-3">
                    {botRecords.map((bot) => {
                      const bandLabel =
                        bot.avgMin != null && bot.avgMax != null
                          ? `${bot.avgMin}–${bot.avgMax}`
                          : null;
                      const userAhead = bot.userWins > bot.botWins;
                      const botAhead = bot.botWins > bot.userWins;

                      return (
                        <li
                          key={bot.botId}
                          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
                                  <Bot size={16} />
                                </span>
                                <h3 className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                  {bot.botName}
                                </h3>
                                {bandLabel && (
                                  <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-800">
                                    {bandLabel}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 ml-10">
                                {bot.played} match{bot.played === 1 ? '' : 'es'}
                              </p>
                            </div>

                            <div className="flex items-center gap-3 sm:gap-4 ml-auto">
                              <div className="text-center min-w-[4.5rem]">
                                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                                  {youLabel}
                                </p>
                                <p
                                  className={`text-2xl font-bold tabular-nums ${
                                    userAhead
                                      ? 'text-green-600 dark:text-green-400'
                                      : 'text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {bot.userWins}
                                </p>
                              </div>
                              <span className="text-slate-300 dark:text-slate-600 font-bold text-sm pt-4">
                                –
                              </span>
                              <div className="text-center min-w-[4.5rem]">
                                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                                  Bot
                                </p>
                                <p
                                  className={`text-2xl font-bold tabular-nums ${
                                    botAhead
                                      ? 'text-red-500 dark:text-red-400'
                                      : 'text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {bot.botWins}
                                </p>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })()}
        </div>


    </div>);
  };

  const renderHeadToHead = () => {
      const p1 = allUsers.find(p => p.id === h2hPlayer1);
      const p2 = allUsers.find(p => p.id === h2hPlayer2);

      const p1WinStats = winsForPlayer(h2hDoc, h2hPlayer1);
      const p2WinStats = winsForPlayer(h2hDoc, h2hPlayer2);
      const p1Wins = { x01: p1WinStats.x01, cricket: p1WinStats.cricket };
      const p2Wins = { x01: p2WinStats.x01, cricket: p2WinStats.cricket };
      const h2hGamesTotal = h2hDoc?.games ?? p1WinStats.total + p2WinStats.total;

      // Embedded on h2h doc — at most H2H_RECENT_LIMIT, zero extra match reads.
      const commonMatches = (h2hDoc?.recentMatches ?? []).slice(0, H2H_RECENT_LIMIT);

      return (
          <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
              <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">Player 1</label>
                      <select 
                        className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        value={h2hPlayer1}
                        onChange={(e) => setH2hPlayer1(e.target.value)}
                      >
                          <option value="">Select Player</option>
                          {allUsersAlphabetical.map(p => <option key={p.id} value={p.id} disabled={p.id === h2hPlayer2}>{p.username || p.email}</option>)}
                      </select>
                  </div>
                  <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">Player 2</label>
                      <select 
                        className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        value={h2hPlayer2}
                        onChange={(e) => setH2hPlayer2(e.target.value)}
                      >
                          <option value="">Select Player</option>
                          {allUsersAlphabetical.map(p => <option key={p.id} value={p.id} disabled={p.id === h2hPlayer1}>{p.username || p.email}</option>)}
                      </select>
                  </div>
              </div>

              {h2hPlayer1 && h2hPlayer2 && (
                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
                      <div className="flex items-center justify-between p-6 bg-gradient-to-br from-slate-800 to-slate-900 text-white">
                          <div className="text-center w-1/3">
                              <button
                                type="button"
                                onClick={() => handlePlayerClick(p1)}
                                className="text-2xl font-bold hover:text-green-400 transition-colors"
                              >
                                {p1?.username}
                              </button>
                          </div>
                          <div className="text-center w-1/3">
                              <div className="text-xl font-black italic text-yellow-500">VS</div>
                              <div className="text-xs mt-1 opacity-50">
                                {h2hDocLoading ? '…' : `${h2hGamesTotal} Matches`}
                              </div>
                          </div>
                          <div className="text-center w-1/3">
                              <button
                                type="button"
                                onClick={() => handlePlayerClick(p2)}
                                className="text-2xl font-bold hover:text-blue-400 transition-colors"
                              >
                                {p2?.username}
                              </button>
                          </div>
                      </div>
                      
                      {/* Score Stats */}
                      <div className="p-6 space-y-6 border-b border-slate-100 dark:border-slate-700">
                          <div className="flex justify-between items-center">
                              <span className="w-1/3 text-center text-3xl font-bold text-green-600">{p1Wins.x01}</span>
                              <span className="w-1/3 text-center font-semibold text-slate-600 dark:text-slate-300">X01 Wins</span>
                              <span className="w-1/3 text-center text-3xl font-bold text-blue-600">{p2Wins.x01}</span>
                          </div>
                          <div className="flex justify-between items-center">
                              <span className="w-1/3 text-center text-3xl font-bold text-green-600">{p1Wins.cricket}</span>
                              <span className="w-1/3 text-center font-semibold text-slate-600 dark:text-slate-300">Cricket Wins</span>
                              <span className="w-1/3 text-center text-3xl font-bold text-blue-600">{p2Wins.cricket}</span>
                          </div>

                          {/* X01 Averages — paired best (amber) + overall (blue) per metric */}
                          {[
                              {
                                  label: '9-dart Average',
                                  rows: [
                                      { sub: 'Best', p1v: p1?.best9DartAvg, p2v: p2?.best9DartAvg, color: 'amber' as const },
                                      { sub: 'Overall', p1v: p1?.overall9DartAvg, p2v: p2?.overall9DartAvg, color: 'blue' as const },
                                  ],
                              },
                              {
                                  label: '12-dart Average',
                                  rows: [
                                      { sub: 'Best', p1v: p1?.best12DartAvg, p2v: p2?.best12DartAvg, color: 'amber' as const },
                                      { sub: 'Overall', p1v: p1?.overall12DartAvg, p2v: p2?.overall12DartAvg, color: 'blue' as const },
                                  ],
                              },
                          ].map(({ label, rows }) => (
                              <div key={label} className="space-y-1">
                                  <div className="text-center text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">{label}</div>
                                  {rows.map(({ sub, p1v, p2v, color }) => {
                                      const p1Better = p1v != null && (p2v == null || p1v > p2v);
                                      const p2Better = p2v != null && (p1v == null || p2v > p1v);
                                      const fmt = (v: number | undefined) => v != null ? v.toFixed(1) : '—';
                                      const valColor = (better: boolean) => better
                                          ? (color === 'amber' ? 'text-amber-500' : 'text-blue-500')
                                          : 'text-slate-400 dark:text-slate-500';
                                      return (
                                          <div key={sub} className="flex justify-between items-center">
                                              <span className={`w-1/3 text-center text-xl font-bold font-mono ${valColor(p1Better)}`}>{fmt(p1v)}</span>
                                              <span className="w-1/3 text-center text-xs text-slate-400 dark:text-slate-500">{sub}</span>
                                              <span className={`w-1/3 text-center text-xl font-bold font-mono ${valColor(p2Better)}`}>{fmt(p2v)}</span>
                                          </div>
                                      );
                                  })}
                              </div>
                          ))}
                          {/* Single-value records */}
                          {[
                              { label: 'Highest Checkout', p1v: p1?.allTimeHighestCheckout, p2v: p2?.allTimeHighestCheckout },
                              { label: 'Best Streak', p1v: p1?.bestWinStreak, p2v: p2?.bestWinStreak },
                              { label: 'Current Streak', p1v: p1?.currentWinStreak, p2v: p2?.currentWinStreak },
                          ].map(({ label, p1v, p2v }) => {
                              const p1Better = p1v != null && (p2v == null || p1v > p2v);
                              const p2Better = p2v != null && (p1v == null || p2v > p1v);
                              const fmt = (v: number | undefined) => v != null ? String(v) : '—';
                              return (
                                  <div key={label} className="flex justify-between items-center">
                                      <span className={`w-1/3 text-center text-xl font-bold font-mono ${p1Better ? 'text-green-600' : 'text-slate-400 dark:text-slate-500'}`}>{fmt(p1v)}</span>
                                      <span className="w-1/3 text-center text-sm font-semibold text-slate-600 dark:text-slate-300">{label}</span>
                                      <span className={`w-1/3 text-center text-xl font-bold font-mono ${p2Better ? 'text-green-600' : 'text-slate-400 dark:text-slate-500'}`}>{fmt(p2v)}</span>
                                  </div>
                              );
                          })}
                      </div>

                      {/* Shared tournament placements from tournamentResults intersection */}
                      {(() => {
                        const shared = sharedTournamentPlacements(
                          p1?.tournamentResults,
                          p2?.tournamentResults,
                          h2hPlayer1,
                          h2hPlayer2
                        );

                        const labelCounts = new Map<string, number>();
                        const placementSeries = shared.map((t) => {
                          const rawLabel = new Date(t.date).toLocaleDateString();
                          const count = (labelCounts.get(rawLabel) ?? 0) + 1;
                          labelCounts.set(rawLabel, count);
                          const label = count === 1 ? rawLabel : `${rawLabel} (${count})`;
                          return {
                            label,
                            p1Placement: t.places[h2hPlayer1] ?? 0,
                            p2Placement: t.places[h2hPlayer2] ?? 0,
                          };
                        });

                        if (shared.length === 0) return null;

                        const p1Name = p1?.username || p1?.email || 'Player 1';
                        const p2Name = p2?.username || p2?.email || 'Player 2';

                        const buildMedalStats = (playerId: string, playerName: string) => {
                          let first = 0;
                          let second = 0;
                          let third = 0;
                          shared.forEach((t) => {
                            const place = t.places[playerId];
                            if (place === 1) first++;
                            else if (place === 2) second++;
                            else if (place === 3) third++;
                          });
                          const played = shared.length;
                          const medalPoints = first * 3 + second * 2 + third * 1;
                          const medalIndex = played > 0 ? medalPoints / played : 0;
                          return {
                            id: playerId,
                            name: playerName,
                            tournamentsPlayed: played,
                            first,
                            second,
                            third,
                            medalIndex,
                          };
                        };

                        const h2hTournamentRows = [
                          buildMedalStats(h2hPlayer1, p1Name),
                          buildMedalStats(h2hPlayer2, p2Name),
                        ];

                        const [p1T, p2T] = h2hTournamentRows;

                        const comparisonRows: {
                          label: string;
                          p1v: number;
                          p2v: number;
                          format?: (v: number) => string;
                          accent?: 'yellow' | 'slate' | 'orange' | 'green';
                        }[] = [
                          { label: 'Shared tournaments', p1v: p1T.tournamentsPlayed, p2v: p2T.tournamentsPlayed },
                          { label: '1st', p1v: p1T.first, p2v: p2T.first, accent: 'yellow' },
                          { label: '2nd', p1v: p1T.second, p2v: p2T.second, accent: 'slate' },
                          { label: '3rd', p1v: p1T.third, p2v: p2T.third, accent: 'orange' },
                          {
                            label: 'MPI',
                            p1v: p1T.medalIndex,
                            p2v: p2T.medalIndex,
                            format: (v) => v.toFixed(2),
                            accent: 'green',
                          },
                        ];

                        const accentClass = (accent: typeof comparisonRows[number]['accent'], better: boolean) => {
                          if (!better) return 'text-slate-400 dark:text-slate-500';
                          switch (accent) {
                            case 'yellow':
                              return 'text-yellow-500';
                            case 'slate':
                              return 'text-slate-500 dark:text-slate-300';
                            case 'orange':
                              return 'text-orange-500';
                            case 'green':
                              return 'text-green-600';
                            default:
                              return 'text-green-600';
                          }
                        };

                        return (
                          <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-700 space-y-4">
                            <div className="space-y-6">
                              {comparisonRows.map(({ label, p1v, p2v, format, accent }) => {
                                const p1Better = p1v > p2v;
                                const p2Better = p2v > p1v;
                                const fmt = format ?? ((v: number) => String(v));
                                return (
                                  <div key={label} className="flex justify-between items-center">
                                    <span
                                      className={`w-1/3 text-center text-3xl font-bold font-mono ${accentClass(
                                        accent,
                                        p1Better || (!p1Better && !p2Better)
                                      )}`}
                                    >
                                      {fmt(p1v)}
                                    </span>
                                    <span className="w-1/3 text-center font-semibold text-slate-600 dark:text-slate-300">
                                      {label}
                                    </span>
                                    <span
                                      className={`w-1/3 text-center text-3xl font-bold font-mono ${accentClass(
                                        accent,
                                        p2Better || (!p1Better && !p2Better)
                                      )}`}
                                    >
                                      {fmt(p2v)}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>

                            {placementSeries.length > 0 && (
                              <div>
                                <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-3 text-center">
                                  Tournament Placements Over Time
                                </h3>
                                <div className="h-56 w-full">
                                  <ResponsiveContainer width="100%" height="100%">
                                    <LineChart
                                      data={placementSeries}
                                      margin={{ top: 10, right: 12, left: -8, bottom: 24 }}
                                    >
                                      <CartesianGrid
                                        strokeDasharray="3 3"
                                        stroke={isDarkMode ? '#1f2937' : '#e5e7eb'}
                                        vertical={false}
                                      />
                                      <XAxis
                                        dataKey="label"
                                        tick={{ fontSize: 10, fill: chartColors.tick }}
                                        interval={Math.max(0, Math.floor(placementSeries.length / 6) - 1)}
                                        angle={-25}
                                        textAnchor="end"
                                        height={40}
                                      />
                                      <YAxis
                                        type="number"
                                        domain={['dataMin', 'dataMax']}
                                        reversed
                                        allowDecimals={false}
                                        tickFormatter={(v) => `#${v}`}
                                        width={32}
                                        tick={{ fontSize: 10, fill: chartColors.tick }}
                                      />
                                      <Tooltip
                                        cursor={{ stroke: chartColors.cursor }}
                                        contentStyle={{
                                          backgroundColor: chartColors.tooltipBg,
                                          borderColor: chartColors.tooltipBorder,
                                        }}
                                        labelStyle={{ color: chartColors.tooltipTitle }}
                                        formatter={(value: any, key: any) => [
                                          `#${value}`,
                                          key === 'p1Placement' ? p1Name : p2Name,
                                        ]}
                                      />
                                      <Legend
                                        formatter={(value) =>
                                          value === 'p1Placement' ? p1Name : p2Name
                                        }
                                      />
                                      <Line
                                        type="monotone"
                                        dataKey="p1Placement"
                                        name="p1Placement"
                                        stroke="#16a34a"
                                        strokeWidth={2}
                                        dot={{ r: 3, strokeWidth: 1, stroke: '#16a34a', fill: '#fff' }}
                                        activeDot={{ r: 5 }}
                                      />
                                      <Line
                                        type="monotone"
                                        dataKey="p2Placement"
                                        name="p2Placement"
                                        stroke="#2563eb"
                                        strokeWidth={2}
                                        dot={{ r: 3, strokeWidth: 1, stroke: '#2563eb', fill: '#fff' }}
                                        activeDot={{ r: 5 }}
                                      />
                                    </LineChart>
                                  </ResponsiveContainer>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Recent Matches List in H2H */}
                      <div className="p-4 bg-slate-50 dark:bg-slate-800">
                          <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-3">Recent Encounters</h4>
                          <div className="space-y-2">
                              {h2hDocLoading && (
                                <p className="text-sm text-slate-400 dark:text-slate-500 text-center italic">Loading encounters…</p>
                              )}
                              {!h2hDocLoading && commonMatches.length === 0 && (
                                <p className="text-sm text-slate-400 dark:text-slate-500 text-center italic">No matches found between these players.</p>
                              )}
                              {commonMatches.map(m => {
                                  const isP1Winner = m.winnerId === h2hPlayer1;
                                  const p1Score = m.finalScores.find(fs => fs.playerId === h2hPlayer1)?.score ?? '-';
                                  const p2Score = m.finalScores.find(fs => fs.playerId === h2hPlayer2)?.score ?? '-';
                                  const p1Avg12 =
                                    m.avg12ByPlayer?.[h2hPlayer1] ??
                                    computeMatch12DartAverage(m, h2hPlayer1);
                                  const p2Avg12 =
                                    m.avg12ByPlayer?.[h2hPlayer2] ??
                                    computeMatch12DartAverage(m, h2hPlayer2);

                                  return (
                                    <div
                                      key={m.id}
                                      className="bg-white dark:bg-slate-900 p-3 rounded border border-slate-200 dark:border-slate-700 text-sm"
                                    >
                                      {/* Top center: mode + date */}
                                      <div className="flex flex-col items-center mb-2">
                                        <span className="font-mono text-xs bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-full inline-block">
                                          {m.mode}
                                        </span>
                                        <span className="text-slate-400 dark:text-slate-500 text-xs mt-1">
                                          {new Date(m.date).toLocaleDateString()}
                                        </span>
                                      </div>

                                      {/* Names row */}
                                      <div className="flex items-center justify-between mb-1">
                                        <div className="w-2/5 text-left">
                                          <button
                                            type="button"
                                            onClick={() => handlePlayerClick(p1)}
                                            className={`truncate text-sm font-semibold hover:underline ${
                                              isP1Winner
                                                ? 'text-green-600 dark:text-green-400'
                                                : 'text-slate-700 dark:text-slate-200'
                                            }`}
                                          >
                                            {p1?.username}
                                          </button>
                                        </div>
                                        <div className="w-1/5" />
                                        <div className="w-2/5 text-right">
                                          <button
                                            type="button"
                                            onClick={() => handlePlayerClick(p2)}
                                            className={`truncate text-sm font-semibold hover:underline ${
                                              !isP1Winner
                                                ? 'text-green-600 dark:text-green-400'
                                                : 'text-slate-700 dark:text-slate-200'
                                            }`}
                                          >
                                            {p2?.username}
                                          </button>
                                        </div>
                                      </div>

                                      {/* Centered scores with vs */}
                                      <div className="mb-1 flex items-center justify-center font-mono text-slate-700 dark:text-slate-200">
                                        <span
                                          className={`text-lg font-bold ${
                                            isP1Winner
                                              ? 'text-green-600 dark:text-green-400'
                                              : 'text-slate-400 dark:text-slate-500'
                                          }`}
                                        >
                                          {p1Score}
                                        </span>
                                        <span className="mx-2 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                          vs
                                        </span>
                                        <span
                                          className={`text-lg font-bold ${
                                            !isP1Winner
                                              ? 'text-green-600 dark:text-green-400'
                                              : 'text-slate-400 dark:text-slate-500'
                                          }`}
                                        >
                                          {p2Score}
                                        </span>
                                      </div>

                                      {/* 12-dart averages under names */}
                                      {(p1Avg12 != null || p2Avg12 != null) && (
                                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                                          <div className="w-2/5 text-left font-mono">
                                            <span className="text-[9px] uppercase tracking-wide mr-1">
                                              12 dart avg.:
                                            </span>
                                            <span>
                                              {p1Avg12 != null ? p1Avg12.toFixed(1) : '—'}
                                            </span>
                                          </div>
                                          <div className="w-1/5" />
                                          <div className="w-2/5 text-right font-mono">
                                            <span className="text-[9px] uppercase tracking-wide mr-1">
                                              12 dart avg.:
                                            </span>
                                            <span>
                                              {p2Avg12 != null ? p2Avg12.toFixed(1) : '—'}
                                            </span>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                              })}
                          </div>
                      </div>
                  </div>
              )}

              {(!h2hPlayer1 || !h2hPlayer2) && (
                  <div className="text-center py-12 text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-800 rounded-xl border border-dashed border-slate-300 dark:border-slate-600">
                      <User className="mx-auto mb-2 opacity-20" size={48} />
                      <p>Select two players to compare stats</p>
                  </div>
              )}
          </div>
      );
  };

  const renderTournaments = () => {
    const filterOpts = {
      year: tournamentYearFilter,
      pubCounterOnly: pubCounterTournamentsOnly,
    };

    // Charts from aggregated user doc; recent list loaded via getDoc (see effect)
    const resultSeries = tournamentResultSeries(userProfile?.tournamentResults, filterOpts);

    const placementSeries = uniqueLabelsForSeries(
      resultSeries.map((r, index) => ({
        seq: index + 1,
        label: new Date(r.date).toLocaleDateString(),
        placement: r.place,
      }))
    );

    const avg12Series = uniqueLabelsForSeries(
      resultSeries
        .filter((r) => r.tournamentAvg12 != null)
        .map((r, index) => ({
          seq: index + 1,
          label: new Date(r.date).toLocaleDateString(),
          avg12: r.tournamentAvg12 as number,
        }))
    );

    const recentTournaments = recentTournamentDocs;

    const medalColors = ['text-yellow-500', 'text-slate-400', 'text-orange-500'];
    const medalLabels = ['🥇', '🥈', '🥉'];

    const getParticipantName = (t: any, playerId: string) => {
        const snap = t.participants?.find((p: any) => p.id === playerId);
        return snap?.name ?? getPlayerName(playerId);
    };

    return (
        <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex items-center gap-2 cursor-pointer select-none w-fit">
                <input
                  type="checkbox"
                  checked={pubCounterTournamentsOnly}
                  onChange={(e) => setPubCounterTournamentsOnly(e.target.checked)}
                  className="rounded border-slate-300 accent-green-600 focus:ring-green-500"
                />
                <span className="text-sm text-slate-600 dark:text-slate-300">
                  Pub counter tournaments only
                </span>
              </label>

              <div className="flex items-center gap-1.5 overflow-x-auto overscroll-x-contain touch-pan-x pb-0.5 -mx-1 px-1">
                {x01LeaderboardYears.map((year) => (
                  <button
                    key={year}
                    type="button"
                    onClick={() => setTournamentYearFilter(year)}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                      tournamentYearFilter === year
                        ? 'bg-white dark:bg-slate-800 text-green-700 dark:text-green-300 border border-slate-200 dark:border-slate-700'
                        : 'text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    {year}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setTournamentYearFilter('all')}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                    tournamentYearFilter === 'all'
                      ? 'bg-white dark:bg-slate-800 text-green-700 dark:text-green-300 border border-slate-200 dark:border-slate-700'
                      : 'text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  All Time
                </button>
              </div>
            </div>

            {tournamentStats.length === 0 || !tournamentStats.some(s => s.tournamentsPlayed > 0) ? (
                <div className="text-center py-12 text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-800 rounded-xl border border-dashed border-slate-300 dark:border-slate-600">
                    <Trophy className="mx-auto mb-2 opacity-20" size={48} />
                    <p>
                      {pubCounterTournamentsOnly
                        ? 'No pub counter tournament history found'
                        : 'No tournament history found'}
                      {tournamentYearFilter !== 'all' ? ` for ${tournamentYearFilter}.` : '.'}
                    </p>
                </div>
            ) : (
                <>
                    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm sm:overflow-x-auto">
                        <table className="w-full text-xs sm:text-sm min-w-0 sm:min-w-[500px] table-fixed sm:table-auto">
                            <thead>
                                <tr className="text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                                    <th className="sticky left-0 bg-slate-50 dark:bg-slate-800 px-1.5 py-2 sm:p-3 text-left w-[88px] sm:w-1/3">
                                      <span className="truncate block">Player</span>
                                    </th>
                                    <th className="px-1.5 py-2 sm:p-3 text-center w-12 sm:w-auto">
                                      <span className="sm:hidden">T</span>
                                      <span className="hidden sm:inline">Tournaments</span>
                                    </th>
                                    <th className="px-1.5 py-2 sm:p-3 text-center text-yellow-500 w-10 sm:w-auto">1st</th>
                                    <th className="px-1.5 py-2 sm:p-3 text-center text-slate-500 w-10 sm:w-auto">2nd</th>
                                    <th className="px-1.5 py-2 sm:p-3 text-center text-orange-500 w-10 sm:w-auto">3rd</th>
                                    <th className="px-1.5 py-2 sm:p-3 text-center relative w-14 sm:w-auto">
                                        <span
                                          className="inline-flex items-center gap-1 cursor-help"
                                          onMouseEnter={() => setMedalTooltipVisible(true)}
                                          onMouseLeave={() => setMedalTooltipVisible(false)}
                                        >
                                          <span className="sm:hidden">MPI</span>
                                          <span className="hidden sm:inline">Medal point index</span>
                                          <Info size={14} className="text-slate-400 dark:text-slate-500 shrink-0 hidden sm:inline" />
                                        </span>
                                        {medalTooltipVisible && (
                                          <div
                                            className="absolute right-0 top-full z-50 mt-1 w-64 px-3 py-2 text-xs rounded-lg shadow-lg border bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200"
                                            onMouseEnter={() => setMedalTooltipVisible(true)}
                                            onMouseLeave={() => setMedalTooltipVisible(false)}
                                          >
                                            <p className="font-medium mb-1">Medal points</p>
                                            <p className="text-slate-500 dark:text-slate-400">Gold = 3 pts, Silver = 2 pts, Bronze = 1 pt.</p>
                                            <p className="mt-1 text-slate-500 dark:text-slate-400">Medal % = (your medal points total) / tournaments played. .</p>
                                          </div>
                                        )}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {tournamentStats.map((stat) => (
                                    <tr
                                        key={stat.id}
                                        className={`border-b border-slate-50 dark:border-slate-800 last:border-0 ${stat.id === userProfile?.id ? 'bg-green-50 dark:bg-green-900/20' : ''}`}
                                        >
                                        <td className={`sticky left-0 px-1.5 py-2 sm:p-3 font-medium text-slate-800 dark:text-slate-200 w-[88px] sm:w-auto ${stat.id === userProfile?.id ? 'bg-green-50 dark:bg-green-900/20' : 'bg-white dark:bg-slate-900'}`}>
                                          <button
                                            type="button"
                                            onClick={() => handlePlayerClick(stat.id)}
                                            className="truncate block max-w-full hover:text-green-600 dark:hover:text-green-400 transition-colors text-left"
                                          >
                                            {stat.name}
                                          </button>
                                        </td>
                                        <td className="px-1.5 py-2 sm:p-3 text-center font-mono tabular-nums text-slate-500 dark:text-slate-400">{stat.tournamentsPlayed}</td>
                                        <td className="px-1.5 py-2 sm:p-3 text-center font-bold font-mono tabular-nums text-yellow-500">{stat.podiums.first}</td>
                                        <td className="px-1.5 py-2 sm:p-3 text-center font-bold font-mono tabular-nums text-slate-500 dark:text-slate-400">{stat.podiums.second}</td>
                                        <td className="px-1.5 py-2 sm:p-3 text-center font-bold font-mono tabular-nums text-orange-500">{stat.podiums.third}</td>
                                        <td className="px-1.5 py-2 sm:p-3 text-center font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                            {stat.tournamentsPlayed === 0
                                                ? '—'
                                                : stat.medalIndex.toFixed(2)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {placementSeries.length > 0 && (
                      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-3 sm:p-4">
                        <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-3 text-center">
                          Your Tournament Placements Over Time
                        </h3>
                        <div className="h-56 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart
                              data={placementSeries}
                              margin={{ top: 10, right: 12, left: -8, bottom: 24 }}
                            >
                              <CartesianGrid
                                strokeDasharray="3 3"
                                stroke={isDarkMode ? '#1f2937' : '#e5e7eb'}
                                vertical={false}
                              />
                              <XAxis
                                dataKey="label"
                                tick={{ fontSize: 10, fill: chartColors.tick }}
                                interval={Math.max(
                                  0,
                                  Math.floor(placementSeries.length / 6) - 1
                                )}
                                angle={-25}
                                textAnchor="end"
                                height={40}
                              />
                              <YAxis
                                type="number"
                                domain={['dataMin', 'dataMax']}
                                reversed
                                allowDecimals={false}
                                tickFormatter={(v) => `#${v}`}
                                width={32}
                                tick={{
                                  fontSize: 10,
                                  fill: chartColors.tick,
                                }}
                              />
                              <Tooltip
                                cursor={{ stroke: chartColors.cursor }}
                                contentStyle={{
                                  backgroundColor: chartColors.tooltipBg,
                                  borderColor: chartColors.tooltipBorder,
                                }}
                                labelStyle={{
                                  color: chartColors.tooltipTitle,
                                }}
                                formatter={(value: any) => [
                                  `#${value}`,
                                  'Placement',
                                ]}
                              />
                              <Line
                                type="monotone"
                                dataKey="placement"
                                stroke="#22c55e"
                                strokeWidth={2}
                                dot={{ r: 3, strokeWidth: 1, stroke: '#16a34a' }}
                                activeDot={{ r: 5 }}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}

                    {avg12Series.length > 0 && (
                      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-3 sm:p-4">
                        <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-3 text-center">
                          Your 12-dart Tournament Average Over Time
                        </h3>
                        <div className="h-56 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart
                              data={avg12Series}
                              margin={{ top: 10, right: 12, left: -8, bottom: 24 }}
                            >
                              <CartesianGrid
                                strokeDasharray="3 3"
                                stroke={isDarkMode ? '#1f2937' : '#e5e7eb'}
                                vertical={false}
                              />
                              <XAxis
                                dataKey="label"
                                tick={{ fontSize: 10, fill: chartColors.tick }}
                                interval={Math.max(
                                  0,
                                  Math.floor(avg12Series.length / 6) - 1
                                )}
                                angle={-25}
                                textAnchor="end"
                                height={40}
                              />
                              <YAxis
                                type="number"
                                domain={['dataMin', 'dataMax']}
                                allowDecimals
                                width={40}
                                tickFormatter={(v) =>
                                  typeof v === 'number' ? v.toFixed(1) : v
                                }
                                tick={{
                                  fontSize: 10,
                                  fill: chartColors.tick,
                                }}
                              />
                              <Tooltip
                                cursor={{ stroke: chartColors.cursor }}
                                contentStyle={{
                                  backgroundColor: chartColors.tooltipBg,
                                  borderColor: chartColors.tooltipBorder,
                                }}
                                content={({ active, payload }) => {
                                  if (!active || !payload?.length) return null;
                                  const d = payload[0].payload;
                                  return (
                                    <div
                                      style={{
                                        backgroundColor: chartColors.tooltipBg,
                                        borderColor: chartColors.tooltipBorder,
                                        color: chartColors.tooltipTitle,
                                      }}
                                      className="border rounded-lg shadow-md px-3 py-2 text-sm"
                                    >
                                      <p className="font-bold mb-1">{d.label}</p>
                                      <p style={{ color: chartColors.tooltipMuted }}>
                                        12-dart avg:{' '}
                                        <span className="font-bold" style={{ color: chartColors.tooltipTitle }}>
                                          {typeof d.avg12 === 'number' ? d.avg12.toFixed(1) : d.avg12}
                                        </span>
                                      </p>
                                    </div>
                                  );
                                }}
                              />
                              <Line
                                type="monotone"
                                dataKey="avg12"
                                stroke="#3b82f6"
                                strokeWidth={2}
                                dot={{ r: 3, strokeWidth: 1, stroke: '#2563eb' }}
                                activeDot={{ r: 5 }}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}

                    {recentTournaments.length > 0 && (
                        <div className="space-y-2">
                            <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide px-1">Recent Tournaments</h3>
                            {recentTournaments.map(t => {
                                const isExpanded = expandedTournamentId === t.id;
                                const date = new Date(t.dateFinished ?? t.dateCreated).toLocaleDateString();
                                const userPlace =
                                  userProfile?.id != null
                                    ? getStandingPlace(t.standings, userProfile.id)
                                    : null;
                                const placementLabel =
                                  userPlace === 1
                                    ? '🥇'
                                    : userPlace === 2
                                      ? '🥈'
                                      : userPlace === 3
                                        ? '🥉'
                                        : userPlace != null
                                          ? `#${userPlace}`
                                          : null;
                                const placementColor =
                                  userPlace === 1
                                    ? 'text-yellow-500'
                                    : userPlace === 2
                                      ? 'text-slate-400'
                                      : userPlace === 3
                                        ? 'text-orange-500'
                                        : 'text-slate-500 dark:text-slate-400';
                                const hasAvg9 = !!t.standings?.some((s: any) => s.tournamentAvg9 != null);
                                const hasAvg12 = !!t.standings?.some((s: any) => s.tournamentAvg12 != null);
                                const showAverages = hasAvg9 || hasAvg12;
                                return (
                                    <div key={t.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
                                        <button
                                            onClick={() => setExpandedTournamentId(isExpanded ? null : t.id)}
                                            className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                                        >
                                            <div className="flex items-center gap-3">
                                                <Trophy size={16} className="text-yellow-500 shrink-0" />
                                                <div className="text-left">
                                                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                                                      {t.mode} · {t.playerIds.length} players
                                                    </p>
                                                    <p className="text-xs text-slate-400 dark:text-slate-500">
                                                      {date}
                                                      {t.format && (
                                                        <span className="ml-2 inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                                          {t.format === 'cup' ? 'Cup' : 'League'}
                                                        </span>
                                                      )}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                {placementLabel && (
                                                    <span className={`text-sm font-bold ${placementColor}`}>{placementLabel}</span>
                                                )}
                                                {isExpanded ? <ChevronUp size={16} className="text-slate-400 shrink-0" /> : <ChevronDown size={16} className="text-slate-400 shrink-0" />}
                                            </div>
                                        </button>

                                        {isExpanded && (
                                          <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-3">
                                            {t.standings && t.standings.length > 0 ? (
                                              <div className="overflow-x-auto">
                                                <table className={`w-full text-xs ${showAverages ? 'min-w-[420px]' : 'min-w-[280px]'}`}>
                                                  <thead>
                                                    <tr className="text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-700">
                                                      <th className="p-2 text-left w-10">#</th>
                                                      <th className="p-2 text-left">Player</th>
                                                      <th className="p-2 text-center">Played</th>
                                                      <th className="p-2 text-center">Wins</th>
                                                      {hasAvg9 && <th className="p-2 text-center">9-dart</th>}
                                                      {hasAvg12 && <th className="p-2 text-center">12-dart</th>}
                                                    </tr>
                                                  </thead>
                                                  <tbody>
                                                    {t.standings.map((s: any, i: number) => {
                                                      const place =
                                                        typeof s.place === 'number' && s.place > 0
                                                          ? s.place
                                                          : i + 1;
                                                      const medalIdx = place - 1;
                                                      return (
                                                      <tr
                                                        key={s.playerId}
                                                        className="border-b last:border-0 border-slate-50 dark:border-slate-800"
                                                      >
                                                        <td className="p-2 text-center">
                                                          {medalLabels[medalIdx] ?? `#${place}`}
                                                        </td>
                                                        <td className="p-2">
                                                          <button
                                                            type="button"
                                                            onClick={() => handlePlayerClick(s.playerId)}
                                                            className={`font-medium hover:underline text-left ${
                                                              place <= 3
                                                                ? medalColors[medalIdx]
                                                                : 'text-slate-700 dark:text-slate-200'
                                                            }`}
                                                          >
                                                            {getParticipantName(t, s.playerId)}
                                                          </button>
                                                        </td>
                                                        <td className="p-2 text-center text-slate-500 dark:text-slate-400">
                                                          {s.matchesPlayed ?? '—'}
                                                        </td>
                                                        <td className="p-2 text-center font-semibold text-green-700 dark:text-green-400">
                                                          {s.wins ?? '—'}
                                                        </td>
                                                        {hasAvg9 && (
                                                          <td className="p-2 text-center font-mono text-slate-600 dark:text-slate-300">
                                                            {s.tournamentAvg9 != null
                                                              ? s.tournamentAvg9.toFixed(1)
                                                              : '—'}
                                                          </td>
                                                        )}
                                                        {hasAvg12 && (
                                                          <td className="p-2 text-center font-mono text-slate-600 dark:text-slate-300">
                                                            {s.tournamentAvg12 != null
                                                              ? s.tournamentAvg12.toFixed(1)
                                                              : '—'}
                                                          </td>
                                                        )}
                                                      </tr>
                                                      );
                                                    })}
                                                  </tbody>
                                                </table>
                                              </div>
                                            ) : (
                                              <p className="text-xs text-slate-400 italic">
                                                No standings recorded.
                                              </p>
                                            )}
                                          </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </>
            )}
        </div>
    );
  };

  const renderSessions = () => {
    if (!userProfile) return null;

    const mergedSessions = [...sessionHistory];
    if (
      activeSession &&
      !mergedSessions.some((s) => s.id === activeSession.id)
    ) {
      mergedSessions.unshift(activeSession);
    }

    const userSessions = mergedSessions
      .filter((s) => s.playerIds.includes(userProfile.id))
      .sort((a, b) => {
        if (a.status === 'active' && b.status !== 'active') return -1;
        if (b.status === 'active' && a.status !== 'active') return 1;
        return new Date(b.dateCreated).getTime() - new Date(a.dateCreated).getTime();
      });

    const selectedSession = selectedSessionId
      ? userSessions.find((s) => s.id === selectedSessionId) ?? null
      : null;

    // Prefer live activeSession aggregates when viewing the current session
    const sessionForStats =
      selectedSession &&
      activeSession?.id === selectedSession.id
        ? activeSession
        : selectedSession;

    type PlayerSessionStats = {
      playerId: string;
      name: string;
      played: number;
      wins: number;
      losses: number;
      avg12Sum: number;
      avg12Count: number;
      highestCheckout: number;
    };

    const x01PlayerStats: PlayerSessionStats[] = sessionForStats
      ? sessionForStats.playerIds.map((playerId) => {
          const row = sessionPlayerRow(sessionForStats, playerId, 'x01');
          return {
            ...row,
            name: row.name || getPlayerName(playerId),
          };
        })
      : [];

    const cricketPlayerStats: PlayerSessionStats[] = sessionForStats
      ? sessionForStats.playerIds.map((playerId) => {
          const row = sessionPlayerRow(sessionForStats, playerId, 'cricket');
          return {
            ...row,
            name: row.name || getPlayerName(playerId),
          };
        })
      : [];

    const sortPlayerStats = (stats: PlayerSessionStats[]) =>
      [...stats].sort((a, b) => {
        const aPct = a.played > 0 ? a.wins / a.played : -1;
        const bPct = b.played > 0 ? b.wins / b.played : -1;
        return bPct - aPct || b.wins - a.wins || b.played - a.played;
      });

    const normalStatClass = 'text-slate-700 dark:text-slate-200';
    const highlightStatClass = 'text-yellow-500 font-semibold';
    const winPctClass = (winPct: number | null) => {
      if (winPct == null) return normalStatClass;
      return winPct >= 50
        ? 'text-green-600 dark:text-green-400 font-semibold'
        : 'text-red-500 dark:text-red-400 font-semibold';
    };

    const maxOrNull = (values: number[]) =>
      values.length > 0 ? Math.max(...values) : null;

    const renderX01StatsTable = (stats: PlayerSessionStats[]) => {
      const sorted = sortPlayerStats(stats);
      const showAvg12 = sorted.some((p) => p.avg12Count > 0);
      const showCheckout = sorted.some((p) => p.highestCheckout > 0);
      const maxAvg12 = showAvg12
        ? maxOrNull(
            sorted
              .filter((p) => p.avg12Count > 0)
              .map((p) => p.avg12Sum / p.avg12Count)
          )
        : null;
      const maxCheckout = showCheckout
        ? maxOrNull(sorted.map((p) => p.highestCheckout).filter((v) => v > 0))
        : null;

      return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800">
              <th className="py-2 pr-2 font-semibold">Player</th>
              <th className="py-2 px-2 font-semibold text-right">P</th>
              <th className="py-2 px-2 font-semibold text-right">W</th>
              <th className="py-2 px-2 font-semibold text-right">L</th>
              <th
                className={`py-2 font-semibold text-right ${
                  showAvg12 || showCheckout ? 'px-2' : 'pl-2'
                }`}
              >
                Win%
              </th>
              {showAvg12 && (
                <th className="py-2 px-2 font-semibold text-right">Avg12</th>
              )}
              {showCheckout && (
                <th className="py-2 pl-2 font-semibold text-right">Hi CO</th>
              )}
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => {
              const winPct = p.played > 0 ? (p.wins / p.played) * 100 : null;
              const avg12 = p.avg12Count > 0 ? p.avg12Sum / p.avg12Count : null;
              const isH2hFiltered = sessionH2hFilterPlayerId === p.playerId;
              return (
                <tr
                  key={p.playerId}
                  className={`border-b border-slate-50 dark:border-slate-800/80 ${
                    isH2hFiltered ? 'bg-green-50 dark:bg-green-900/20' : ''
                  }`}
                >
                  <td className="py-2.5 pr-2 font-medium text-slate-800 dark:text-slate-100">
                    <button
                      type="button"
                      onClick={() =>
                        setSessionH2hFilterPlayerId((prev) =>
                          prev === p.playerId ? null : p.playerId
                        )
                      }
                      title={
                        isH2hFiltered
                          ? 'Clear head-to-head filter'
                          : `Show head-to-head for ${p.name}`
                      }
                      className={`truncate max-w-full text-left transition-colors ${
                        isH2hFiltered
                          ? 'text-green-700 dark:text-green-300'
                          : 'hover:text-green-600 dark:hover:text-green-400'
                      }`}
                    >
                      {p.name}
                      {p.playerId === userProfile.id && (
                        <span className="ml-1 text-[10px] text-green-600 dark:text-green-400">
                          you
                        </span>
                      )}
                    </button>
                  </td>
                  <td className={`py-2.5 px-2 text-right font-mono tabular-nums ${normalStatClass}`}>
                    {p.played}
                  </td>
                  <td className={`py-2.5 px-2 text-right font-mono tabular-nums ${normalStatClass}`}>
                    {p.wins}
                  </td>
                  <td className={`py-2.5 px-2 text-right font-mono tabular-nums ${normalStatClass}`}>
                    {p.losses}
                  </td>
                  <td
                    className={`py-2.5 text-right font-mono tabular-nums ${
                      showAvg12 || showCheckout ? 'px-2' : 'pl-2'
                    } ${winPctClass(winPct)}`}
                  >
                    {winPct != null ? `${winPct.toFixed(0)}%` : '—'}
                  </td>
                  {showAvg12 && (
                    <td
                      className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                        avg12 != null &&
                        maxAvg12 != null &&
                        Math.abs(avg12 - maxAvg12) < 0.05
                          ? highlightStatClass
                          : normalStatClass
                      }`}
                    >
                      {avg12 != null ? avg12.toFixed(1) : '—'}
                    </td>
                  )}
                  {showCheckout && (
                    <td
                      className={`py-2.5 pl-2 text-right font-mono tabular-nums ${
                        maxCheckout != null && p.highestCheckout === maxCheckout
                          ? highlightStatClass
                          : normalStatClass
                      }`}
                    >
                      {p.highestCheckout || '—'}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      );
    };

    const renderCricketStatsTable = (stats: PlayerSessionStats[]) => {
      const sorted = sortPlayerStats(stats);

      return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800">
              <th className="py-2 pr-2 font-semibold">Player</th>
              <th className="py-2 px-2 font-semibold text-right">P</th>
              <th className="py-2 px-2 font-semibold text-right">W</th>
              <th className="py-2 px-2 font-semibold text-right">L</th>
              <th className="py-2 pl-2 font-semibold text-right">Win%</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => {
              const winPct = p.played > 0 ? (p.wins / p.played) * 100 : null;
              return (
                <tr
                  key={p.playerId}
                  className="border-b border-slate-50 dark:border-slate-800/80"
                >
                  <td className="py-2.5 pr-2 font-medium text-slate-800 dark:text-slate-100">
                    {p.name}
                    {p.playerId === userProfile.id && (
                      <span className="ml-1 text-[10px] text-green-600 dark:text-green-400">
                        you
                      </span>
                    )}
                  </td>
                  <td className={`py-2.5 px-2 text-right font-mono tabular-nums ${normalStatClass}`}>
                    {p.played}
                  </td>
                  <td className={`py-2.5 px-2 text-right font-mono tabular-nums ${normalStatClass}`}>
                    {p.wins}
                  </td>
                  <td className={`py-2.5 px-2 text-right font-mono tabular-nums ${normalStatClass}`}>
                    {p.losses}
                  </td>
                  <td className={`py-2.5 pl-2 text-right font-mono tabular-nums ${winPctClass(winPct)}`}>
                    {winPct != null ? `${winPct.toFixed(0)}%` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      );
    };

    const pairRows = sessionForStats
      ? sessionPairRowsFromAgg(sessionForStats).map((row) => ({
          ...row,
          aName: row.aName || getPlayerName(row.aId),
          bName: row.bName || getPlayerName(row.bId),
        }))
      : [];

    const filteredPairRows = sessionH2hFilterPlayerId
      ? pairRows.filter(
          (row) =>
            row.aId === sessionH2hFilterPlayerId ||
            row.bId === sessionH2hFilterPlayerId
        )
      : pairRows;

    const sessionH2hFilterPlayerName =
      x01PlayerStats.find((p) => p.playerId === sessionH2hFilterPlayerId)?.name ??
      (selectedSession && sessionH2hFilterPlayerId
        ? selectedSession.playerNames[
            selectedSession.playerIds.indexOf(sessionH2hFilterPlayerId)
          ] || getPlayerName(sessionH2hFilterPlayerId)
        : null);

    const canCreate =
      !activeSession &&
      createSessionSelectedIds.length >= 1 &&
      createSessionSelectedIds.length <= 9;

    const toggleCreatePlayer = (friendId: string) => {
      setCreateSessionSelectedIds((prev) =>
        prev.includes(friendId)
          ? prev.filter((id) => id !== friendId)
          : prev.length >= 9
            ? prev
            : [...prev, friendId]
      );
    };

    const openCreateSession = () => {
      setCreateSessionSelectedIds([]);
      setIsCreateSessionOpen(true);
    };

    const handleCreateSession = async () => {
      if (!userProfile || isCreatingSession) return;
      const selectedFriends = friendProfiles.filter((f) =>
        createSessionSelectedIds.includes(f.id)
      );
      const players = [userProfile, ...selectedFriends];
      setIsCreatingSession(true);
      try {
        const ok = await createSession(players);
        if (ok) {
          setIsCreateSessionOpen(false);
          setCreateSessionSelectedIds([]);
        }
      } finally {
        setIsCreatingSession(false);
      }
    };

    const formatSessionDate = (iso?: string) => {
      if (!iso) return '—';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '—';
      const date = d.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      return `${date}, ${hours}:${minutes}`;
    };

    const formatSessionDuration = (session: { dateCreated: string; dateFinished?: string; status: string }) => {
      const start = new Date(session.dateCreated).getTime();
      if (Number.isNaN(start)) return null;
      const end =
        session.status === 'finished' && session.dateFinished
          ? new Date(session.dateFinished).getTime()
          : Date.now();
      if (Number.isNaN(end) || end < start) return null;

      const totalMinutes = Math.max(0, Math.floor((end - start) / 60000));
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;
      return `${hours}h ${minutes}m`;
    };

    if (selectedSession) {
      return (
        <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedSessionId(null)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ArrowLeft size={16} />
              Sessions
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-5 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-100">
                    Session details
                  </h3>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                      selectedSession.status === 'active'
                        ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {selectedSession.status}
                  </span>
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  {selectedSession.playerNames.join(' · ')}
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                  {formatSessionDate(selectedSession.dateCreated)}
                  {(() => {
                    const duration = formatSessionDuration(selectedSession);
                    return duration ? ` · ${duration}` : '';
                  })()}
                </p>
                <p className="text-sm text-slate-700 dark:text-slate-200 mt-2">
                  {(() => {
                    const n =
                      sessionForStats?.matchIds?.length ??
                      Math.max(
                        0,
                        ...x01PlayerStats.map((p) => p.played),
                        ...cricketPlayerStats.map((p) => p.played)
                      );
                    return n === 1 ? '1 match' : `${n} matches`;
                  })()}
                </p>
              </div>
              {selectedSession.status === 'active' &&
                selectedSession.createdBy === userProfile.id && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => finishSession(selectedSession.id)}
                  >
                    Finish session
                  </Button>
                )}
            </div>

            {x01PlayerStats.every((p) => p.played === 0) &&
            cricketPlayerStats.every((p) => p.played === 0) ? (
              <div className="text-center py-8 text-slate-400 dark:text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                No tagged matches yet. Play a quick match among session players.
                {(sessionForStats?.matchIds?.length ?? 0) > 0 && (
                  <p className="mt-2 text-xs">
                    Run Admin → Rebuild session stats if this session has older matches.
                  </p>
                )}
              </div>
            ) : (
              <>
                {x01PlayerStats.some((p) => p.played > 0) && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                      X01 player stats
                    </h4>
                    {renderX01StatsTable(x01PlayerStats)}
                  </div>
                )}

                {pairRows.some((r) => r.played > 0) && (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Head-to-head
                      </h4>
                      {sessionH2hFilterPlayerId && sessionH2hFilterPlayerName && (
                        <button
                          type="button"
                          onClick={() => setSessionH2hFilterPlayerId(null)}
                          className="inline-flex items-center gap-1 rounded-full bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300 px-2.5 py-1 text-xs font-semibold hover:bg-green-100 dark:hover:bg-green-900/50 transition-colors"
                          title="Clear head-to-head filter"
                        >
                          <span className="truncate max-w-[8rem]">{sessionH2hFilterPlayerName}</span>
                          <X size={12} className="shrink-0" />
                        </button>
                      )}
                    </div>
                    {filteredPairRows.length === 0 ? (
                      <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-4">
                        No head-to-head matchups for this player.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {filteredPairRows.map((row) => (
                            <div
                              key={`${row.aId}-${row.bId}`}
                              className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900"
                            >
                              <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-gradient-to-br from-slate-800 to-slate-900 text-white">
                                <div className="w-[34%] text-center text-sm font-semibold truncate">
                                  {row.aName}
                                </div>
                                <div className="w-[32%] text-center shrink-0">
                                  <div className="text-[11px] font-black italic text-yellow-500 leading-none">VS</div>
                                  <div className="text-[9px] mt-0.5 opacity-50 leading-none">
                                    {row.played} Match{row.played === 1 ? '' : 'es'}
                                  </div>
                                </div>
                                <div className="w-[34%] text-center text-sm font-semibold truncate">
                                  {row.bName}
                                </div>
                              </div>
                              <div className="px-3 py-1.5">
                                <div className="flex justify-between items-center">
                                  <span className="w-1/3 text-center text-base font-bold tabular-nums text-green-600">
                                    {row.aWins}
                                  </span>
                                  <span className="w-1/3 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    X01 Wins
                                  </span>
                                  <span className="w-1/3 text-center text-base font-bold tabular-nums text-blue-600">
                                    {row.bWins}
                                  </span>
                                </div>
                              </div>
                            </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {cricketPlayerStats.some((p) => p.played > 0) && (
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                      Cricket player stats
                    </h4>
                    {renderCricketStatsTable(cricketPlayerStats)}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100">Sessions</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Group casual matches among a fixed roster. One active session per player.
            </p>
          </div>
          <Button
            onClick={openCreateSession}
            disabled={!!activeSession}
            title={activeSession ? 'Finish your active session first' : 'Create session'}
            className="gap-2"
          >
            <Plus size={16} />
            New session
          </Button>
        </div>

        {isCreateSessionOpen && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-800 dark:text-slate-100">Create session</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  You are included automatically. Pick 1–9 friends (2–10 total).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateSessionOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-sm text-slate-700 dark:text-slate-200">
              You · {userProfile.username || userProfile.email}
            </div>

            <div className="max-h-56 overflow-y-auto space-y-1">
              {friendProfiles.length === 0 ? (
                <p className="text-sm text-slate-400 dark:text-slate-500 py-4 text-center">
                  No friends yet. Add friends first.
                </p>
              ) : (
                friendProfiles
                  .slice()
                  .sort((a, b) =>
                    (a.username || a.email || '').localeCompare(b.username || b.email || '')
                  )
                  .map((friend) => {
                    const checked = createSessionSelectedIds.includes(friend.id);
                    return (
                      <label
                        key={friend.id}
                        className={`flex items-center gap-3 rounded-lg px-3 py-2 cursor-pointer transition-colors ${
                          checked
                            ? 'bg-green-50 dark:bg-green-900/20'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCreatePlayer(friend.id)}
                          className="rounded border-slate-300 accent-green-600"
                        />
                        <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                          {friend.username || friend.email}
                        </span>
                      </label>
                    );
                  })
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {createSessionSelectedIds.length + 1} / 10 players
              </span>
              <Button
                onClick={handleCreateSession}
                disabled={!canCreate || isCreatingSession}
              >
                {isCreatingSession ? 'Creating…' : 'Start session'}
              </Button>
            </div>
          </div>
        )}

        {userSessions.length === 0 ? (
          <div className="text-center py-12 text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-800 rounded-xl border border-dashed border-slate-300 dark:border-slate-600">
            <Users className="mx-auto mb-2 opacity-20" size={48} />
            <p>No sessions yet</p>
          </div>
        ) : (
          <div className="space-y-2">
            {userSessions.map((session) => {
              const live =
                activeSession?.id === session.id ? activeSession : session;
              const matchCountDisplay =
                live.matchIds?.length ??
                Math.max(
                  0,
                  ...Object.values(live.playerStats ?? {}).map(
                    (p) => (p.x01?.played ?? 0) + (p.cricket?.played ?? 0)
                  )
                );
              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => setSelectedSessionId(session.id)}
                  className="w-full text-left rounded-xl border px-4 py-3 transition-all border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-green-400 dark:hover:border-green-600 hover:bg-green-50/50 dark:hover:bg-green-900/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                        session.status === 'active'
                          ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {session.status}
                    </span>
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      {matchCountDisplay} match{matchCountDisplay === 1 ? '' : 'es'}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {session.playerNames.join(', ')}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {formatSessionDate(session.dateCreated)}
                    {(() => {
                      const duration = formatSessionDuration(session);
                      return duration ? ` · ${duration}` : '';
                    })()}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 lg:px-6 py-4 space-y-6">
       <div className="text-center">
        <h1 className="text-3xl font-bold text-slate-800 dark:text-slate-100 font-[Roboto_Slab]">Statistics</h1>
      </div>
      
      {renderTabs()}

      {activeTab === 'overview' && renderOverview()}
      {activeTab === 'h2h' && renderHeadToHead()}
      {activeTab === 'tournaments' && renderTournaments()}
      {activeTab === 'sessions' && renderSessions()}

      {confirmAdd180Open && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-lg p-6 w-full max-w-sm space-y-4">
            <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-100">180</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Are you sure you threw a 180?
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setConfirmAdd180Open(false)}
                disabled={adding180}
              >
                Cancel
              </Button>
              <Button
                onClick={async () => {
                  if (!userProfile?.id || adding180) return;
                  setAdding180(true);
                  try {
                    const at = new Date().toISOString();
                    await updateDoc(doc(db, 'users', userProfile.id), {
                      throws180: appendThrows180(existingThrows180(userProfile), [at]),
                      counter180: count180s(userProfile) + 1,
                    });
                    setConfirmAdd180Open(false);
                  } catch (err) {
                    console.error('Failed to increment 180s:', err);
                  } finally {
                    setAdding180(false);
                  }
                }}
                disabled={adding180}
              >
                {adding180 ? 'Saving…' : 'Yes'}
              </Button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
