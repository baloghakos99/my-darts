import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LabelList,
  LineChart,
  Line,
  ReferenceLine,
  ReferenceArea,
} from 'recharts';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useGame } from '../context/GameContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { Button } from './Button';
import { UserPlus } from 'lucide-react';
import { GameMode } from '../types';
import { getStandingPlace } from '../utils/leagueStandings';

interface FriendStatsScreenProps {
  friendProfile: any;
  onBack: () => void;
  onViewFriendStats?: (friendProfile: any) => void;
}

export const FriendStatsScreen: React.FC<FriendStatsScreenProps> = ({
  friendProfile,
  onBack,
  onViewFriendStats,
}) => {
  const { matchHistory, tournamentHistory, ensureHistoriesLoaded } = useGame();
  const { isDarkMode } = useTheme();
  const { userProfile, sendFriendRequest } = useAuth();
  const friendId = friendProfile?.id as string | undefined;
  const name = friendProfile?.username || friendProfile?.email || 'Friend';

  useEffect(() => {
    void ensureHistoriesLoaded({ matches: true, tournaments: true });
  }, [ensureHistoriesLoaded]);

  const [winsLossesPeriod, setWinsLossesPeriod] = useState<'month' | 'year'>('month');
  const [winsLossesSelectedMonthKey, setWinsLossesSelectedMonthKey] = useState('');
  const [winsLossesSelectedYear] = useState(() => new Date().getFullYear());
  const [isMobile, setIsMobile] = useState(false);
  const [addingFriend, setAddingFriend] = useState(false);
  const [theirFriendProfiles, setTheirFriendProfiles] = useState<any[]>([]);

  const friendStatus = useMemo(() => {
    if (!friendId || !userProfile?.friends) return null;
    const entry = userProfile.friends.find((f: any) => f.userId === friendId);
    return entry?.status ?? null;
  }, [friendId, userProfile?.friends]);

  const handleAddFriend = async () => {
    if (!friendId || addingFriend) return;
    setAddingFriend(true);
    try {
      await sendFriendRequest(friendId);
    } catch (err: any) {
      alert(err?.message || 'Could not send friend request');
    } finally {
      setAddingFriend(false);
    }
  };

  useEffect(() => {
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

  useEffect(() => {
    let cancelled = false;
    const loadTheirFriends = async () => {
      const activeFriends = (friendProfile?.friends || []).filter(
        (f: any) => f.status === 'active' && f.userId !== friendId
      );
      if (!activeFriends.length) {
        if (!cancelled) setTheirFriendProfiles([]);
        return;
      }
      const profiles = await Promise.all(
        activeFriends.map((f: any) =>
          getDoc(doc(db, 'users', f.userId)).then((s) =>
            s.exists() ? { id: s.id, ...s.data() } : null
          )
        )
      );
      if (!cancelled) setTheirFriendProfiles(profiles.filter(Boolean) as any[]);
    };
    loadTheirFriends();
    return () => {
      cancelled = true;
    };
  }, [friendProfile?.friends, friendId]);

  const theirFriendMatchupStats = useMemo(() => {
    if (!friendId || theirFriendProfiles.length === 0) return [];
    return theirFriendProfiles
      .map((opponent) => {
        const matches = matchHistory.filter(
          (m) =>
            !m.isBotMatch &&
            m.mode !== GameMode.CRICKET &&
            m.playerIds.includes(friendId) &&
            m.playerIds.includes(opponent.id) &&
            (m.winnerId === friendId || m.winnerId === opponent.id)
        );
        const games = matches.length;
        const wins = matches.filter((m) => m.winnerId === friendId).length;
        const losses = games - wins;
        const winPercentage = games > 0 ? (wins / games) * 100 : 0;
        return {
          id: opponent.id,
          name: opponent.username || opponent.email || 'Friend',
          profile: opponent,
          games,
          wins,
          losses,
          winPercentage,
        };
      })
      .filter((f) => f.games > 0)
      .sort((a, b) => b.games - a.games || b.winPercentage - a.winPercentage);
  }, [friendId, theirFriendProfiles, matchHistory]);

  const chartColors = {
    tick: isDarkMode ? '#94a3b8' : '#64748b',
    cursor: isDarkMode ? '#1e293b' : '#f1f5f9',
    tooltipBg: isDarkMode ? '#1e293b' : '#ffffff',
    tooltipBorder: isDarkMode ? '#334155' : '#e2e8f0',
    tooltipTitle: isDarkMode ? '#ffffff' : '#0f172a',
  };

  const RADIAN = Math.PI / 180;
  const renderCustomizedLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, value, name: segmentName }: any) => {
    const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);
    const color = segmentName === 'Wins' ? '#16a34a' : '#ef4444';

    return (
      <text x={x} y={y} fill={color} textAnchor="middle" dominantBaseline="central" className="text-xs font-bold">
        {value}
      </text>
    );
  };

  const x01Matches = useMemo(
    () =>
      friendId
        ? matchHistory.filter((m) => !m.isBotMatch && m.playerIds.includes(friendId) && m.mode !== GameMode.CRICKET)
        : [],
    [matchHistory, friendId]
  );
  const x01Wins = x01Matches.filter((m) => m.winnerId === friendId).length;
  const x01Games = x01Matches.length;
  const x01PieData =
    x01Games > 0
      ? [
          { name: 'Wins', value: x01Wins },
          { name: 'Losses', value: x01Games - x01Wins },
        ]
      : [];

  const winsLossesByWeekBase = useMemo(() => {
    if (!friendId) return [];

    const pad = (n: number) => String(n).padStart(2, '0');

    const toWeekStart = (d: Date) => {
      const weekStart = new Date(d);
      const day = weekStart.getDay();
      const diff = (day === 0 ? -6 : 1) - day;
      weekStart.setDate(weekStart.getDate() + diff);
      weekStart.setHours(0, 0, 0, 0);

      const key = `${weekStart.getFullYear()}-${pad(weekStart.getMonth() + 1)}-${pad(weekStart.getDate())}`;
      const label = weekStart.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

      return { key, label, ts: weekStart.getTime() };
    };

    const buckets = new Map<string, { weekTs: number; label: string; wins: number; losses: number }>();

    const startDate = new Date(2026, 0, 1, 0, 0, 0, 0);
    const now = new Date();
    const startWeek = toWeekStart(startDate);
    const endWeek = toWeekStart(now);

    let curWeekDate = new Date(startWeek.ts);
    while (curWeekDate.getTime() <= endWeek.ts) {
      const { key, label, ts } = toWeekStart(curWeekDate);
      if (!buckets.has(key)) {
        buckets.set(key, { weekTs: ts, label, wins: 0, losses: 0 });
      }
      curWeekDate.setDate(curWeekDate.getDate() + 7);
    }

    matchHistory
      .filter((m) => m.mode !== GameMode.CRICKET)
      .filter((m) => m.playerIds?.includes(friendId))
      .forEach((m) => {
        const dateStr = m.date;
        if (!dateStr) return;
        const d = new Date(dateStr);
        if (Number.isNaN(d.getTime())) return;
        if (d.getTime() < startDate.getTime()) return;
        if (d.getTime() > now.getTime()) return;

        const winsInc = m.winnerId === friendId ? 1 : 0;
        const lossesInc = winsInc === 1 ? 0 : 1;

        const { key, label, ts } = toWeekStart(d);
        const existing = buckets.get(key);
        if (existing) {
          existing.wins += winsInc;
          existing.losses += lossesInc;
        } else {
          buckets.set(key, { weekTs: ts, label, wins: winsInc, losses: lossesInc });
        }
      });

    return Array.from(buckets.entries())
      .map(([, v]) => v)
      .sort((a, b) => a.weekTs - b.weekTs)
      .filter(({ wins, losses }) => wins + losses > 0)
      .map(({ weekTs, label, wins, losses }) => ({ weekTs, label, wins, losses }));
  }, [matchHistory, friendId]);

  const monthsWithData = useMemo(() => {
    const byMonth = new Map<
      string,
      { key: string; monthStartTs: number; year: number; monthIndex: number; label: string }
    >();

    winsLossesByWeekBase.forEach((w) => {
      const d = new Date(w.weekTs);
      const year = d.getFullYear();
      const monthIndex = d.getMonth();
      const monthStart = new Date(year, monthIndex, 1, 0, 0, 0, 0);
      const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
      if (!byMonth.has(key)) {
        byMonth.set(key, {
          key,
          monthStartTs: monthStart.getTime(),
          year,
          monthIndex,
          label: monthStart.toLocaleDateString(undefined, { month: 'short' }),
        });
      }
    });

    return Array.from(byMonth.values()).sort((a, b) => a.monthStartTs - b.monthStartTs);
  }, [winsLossesByWeekBase]);

  const yearsWithData = useMemo(() => {
    const set = new Set<number>();
    winsLossesByWeekBase.forEach((w) => set.add(new Date(w.weekTs).getFullYear()));
    return Array.from(set.values()).sort((a, b) => a - b);
  }, [winsLossesByWeekBase]);

  const fallbackYear = yearsWithData.length ? yearsWithData[yearsWithData.length - 1] : winsLossesSelectedYear;
  const selectedYear = yearsWithData.includes(winsLossesSelectedYear) ? winsLossesSelectedYear : fallbackYear;

  const selectedMonthKey = (() => {
    if (!monthsWithData.length) return '';
    const hasState =
      winsLossesSelectedMonthKey && monthsWithData.some((m) => m.key === winsLossesSelectedMonthKey);
    return hasState ? winsLossesSelectedMonthKey : monthsWithData[monthsWithData.length - 1].key;
  })();

  const selectedMonth = monthsWithData.find((m) => m.key === selectedMonthKey);
  const monthStartTs = selectedMonth?.monthStartTs ?? 0;
  const monthEndTs = selectedMonth
    ? new Date(selectedMonth.year, selectedMonth.monthIndex + 1, 1, 0, 0, 0, 0).getTime()
    : 0;

  const weeksInSelectedMonth = winsLossesByWeekBase.filter(
    (w) => w.weekTs >= monthStartTs && w.weekTs < monthEndTs
  );

  const monthsInSelectedYear = useMemo(() => {
    const byMonth = new Map<string, { monthStartTs: number; label: string; wins: number; losses: number }>();

    winsLossesByWeekBase.forEach((w) => {
      const d = new Date(w.weekTs);
      const year = d.getFullYear();
      if (year !== selectedYear) return;

      const monthIndex = d.getMonth();
      const monthStart = new Date(year, monthIndex, 1, 0, 0, 0, 0);
      const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
      if (!byMonth.has(key)) {
        byMonth.set(key, {
          monthStartTs: monthStart.getTime(),
          label: monthStart.toLocaleDateString(undefined, { month: 'short' }),
          wins: 0,
          losses: 0,
        });
      }
      const bucket = byMonth.get(key)!;
      bucket.wins += w.wins;
      bucket.losses += w.losses;
    });

    return Array.from(byMonth.entries())
      .map(([, v]) => v)
      .sort((a, b) => a.monthStartTs - b.monthStartTs)
      .filter((m) => m.wins + m.losses > 0)
      .map((m) => ({
        label: m.label,
        wins: m.wins,
        losses: m.losses,
        monthStartTs: m.monthStartTs,
      }));
  }, [winsLossesByWeekBase, selectedYear]);

  const barData = winsLossesPeriod === 'month' ? weeksInSelectedMonth : monthsInSelectedYear;

  const barTotals = barData.reduce(
    (acc, d) => ({
      wins: acc.wins + (typeof d?.wins === 'number' ? d.wins : 0),
      losses: acc.losses + (typeof d?.losses === 'number' ? d.losses : 0),
    }),
    { wins: 0, losses: 0 }
  );
  const winRatePercent =
    barTotals.wins + barTotals.losses > 0
      ? (barTotals.wins / (barTotals.wins + barTotals.losses)) * 100
      : 0;

  const lineData = barData.map((d) => ({
    ...d,
    winLossRatio: d.wins + d.losses > 0 ? d.wins / (d.wins + d.losses) : 0,
  }));

  const placementSeries = useMemo(() => {
    if (!friendId) return [];

    const userFinishedTournaments = [...tournamentHistory]
      .filter((t) => t.status === 'finished' && t.playerIds.includes(friendId))
      .sort(
        (a, b) =>
          new Date(a.dateFinished ?? a.dateCreated).getTime() -
          new Date(b.dateFinished ?? b.dateCreated).getTime()
      );

    const placementSeriesRaw = userFinishedTournaments
      .map((t, index) => {
        const place = getStandingPlace(t.standings, friendId);
        if (place == null) return null;
        const label = new Date(t.dateFinished ?? t.dateCreated).toLocaleDateString();
        return {
          seq: index + 1,
          label,
          placement: place,
        };
      })
      .filter(Boolean) as { seq: number; label: string; placement: number }[];

    const placementLabelCounts = new Map<string, number>();
    return placementSeriesRaw.map((item) => {
      const count = (placementLabelCounts.get(item.label) ?? 0) + 1;
      placementLabelCounts.set(item.label, count);
      const uniqueLabel = count === 1 ? item.label : `${item.label} (${count})`;
      return { ...item, label: uniqueLabel };
    });
  }, [tournamentHistory, friendId]);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 lg:px-6 py-4 space-y-6">
      <div className="relative text-center">
        <button
          onClick={onBack}
          className="absolute left-0 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-green-600 dark:hover:text-green-400 transition-colors"
        >
          ← Back
        </button>
        <div className="flex items-center justify-center gap-3 flex-wrap px-12">
          <h1 className="text-3xl font-bold text-slate-800 dark:text-slate-100 font-[Roboto_Slab]">
            {name}
          </h1>
          {friendId && friendId !== userProfile?.id && friendStatus !== 'active' && (
            friendStatus === 'pending' ? (
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                Request sent
              </span>
            ) : friendStatus === 'requested' ? (
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                Incoming request
              </span>
            ) : (
              <Button
                size="sm"
                onClick={handleAddFriend}
                disabled={addingFriend}
                className="shrink-0"
              >
                <UserPlus size={14} className="mr-1.5" />
                {addingFriend ? 'Adding...' : 'Add friend'}
              </Button>
            )
          )}
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <h3 className="text-lg font-semibold mb-4 text-slate-700 dark:text-slate-200">
            X01 Averages &amp; Records
          </h3>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              {[
                {
                  label: '9-dart Average',
                  best: friendProfile?.best9DartAvg,
                  overall: friendProfile?.overall9DartAvg,
                },
                {
                  label: '12-dart Average',
                  best: friendProfile?.best12DartAvg,
                  overall: friendProfile?.overall12DartAvg,
                },
              ].map(({ label, best, overall }) => (
                <div key={label} className="bg-slate-50 dark:bg-slate-800 rounded-lg p-4 space-y-2">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="text-xl md:text-2xl font-bold font-mono text-amber-500">
                        {best != null ? Number(best).toFixed(1) : '—'}
                      </div>
                      <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Best</div>
                    </div>
                    <div>
                      <div className="text-xl md:text-2xl font-bold font-mono text-blue-500">
                        {overall != null ? Number(overall).toFixed(1) : '—'}
                      </div>
                      <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Overall</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Highest Throw', value: friendProfile?.allTimeHighestThrow },
                { label: 'Highest Checkout', value: friendProfile?.allTimeHighestCheckout },
                { label: 'Current Streak', value: friendProfile?.currentWinStreak },
                { label: 'Best Streak', value: friendProfile?.bestWinStreak },
              ].map(({ label, value }) => (
                <div key={label} className="bg-slate-50 dark:bg-slate-800 rounded-lg p-4">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2 whitespace-nowrap">
                    {label}
                  </div>
                  <div className="text-xl md:text-2xl font-bold font-mono text-green-600">
                    {value ?? '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-center">
          <h3 className="text-lg font-semibold mb-6 text-slate-700 dark:text-slate-200">
            X01 Record ({x01Wins} - {x01Games - x01Wins})
          </h3>
          <div className="h-64 w-full">
            {x01PieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={x01PieData}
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
                No X01 games played yet
              </div>
            )}
          </div>
        </div>
      </div>

      {theirFriendMatchupStats.length > 0 && (
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <h3 className="text-lg font-semibold mb-4 text-slate-700 dark:text-slate-200 text-center">
            Vs Friends
          </h3>
          <div className="space-y-2">
            {theirFriendMatchupStats.map((f) => {
              const isMe = f.id === userProfile?.id;
              return (
              <div
                key={f.id}
                className={`flex items-center justify-between gap-3 rounded-lg px-3 py-3 ${
                  isMe
                    ? 'bg-green-50 dark:bg-green-900/20'
                    : 'bg-slate-50 dark:bg-slate-800/50'
                }`}
              >
                <button
                  type="button"
                  disabled={isMe || !onViewFriendStats}
                  onClick={() => onViewFriendStats?.(f.profile)}
                  className={`truncate text-sm font-semibold min-w-0 text-left transition-colors ${
                    isMe || !onViewFriendStats
                      ? 'text-slate-800 dark:text-slate-100 cursor-default'
                      : 'text-slate-800 dark:text-slate-100 hover:text-green-600 dark:hover:text-green-400'
                  }`}
                >
                  {f.name}
                  {isMe ? (
                    <span className="ml-2 text-xs font-medium text-green-600 dark:text-green-400">
                      (You)
                    </span>
                  ) : null}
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
              );
            })}
          </div>
        </div>
      )}

      {barData.length > 0 && (
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setWinsLossesPeriod('month')}
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                  winsLossesPeriod === 'month'
                    ? 'bg-white dark:bg-slate-800 text-green-700 dark:text-green-300 border border-slate-200 dark:border-slate-700'
                    : 'text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                Month (weekly)
              </button>
              <button
                onClick={() => setWinsLossesPeriod('year')}
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                  winsLossesPeriod === 'year'
                    ? 'bg-white dark:bg-slate-800 text-green-700 dark:text-green-300 border border-slate-200 dark:border-slate-700'
                    : 'text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                Year (monthly)
              </button>
            </div>

            {winsLossesPeriod === 'month' && selectedMonth && monthsWithData.length > 1 && (
              <div className="flex items-center gap-2">
                <button
                  disabled={monthsWithData.findIndex((m) => m.key === selectedMonth.key) <= 0}
                  className="disabled:opacity-50 disabled:cursor-not-allowed p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                  onClick={() => {
                    const idx = monthsWithData.findIndex((m) => m.key === selectedMonth.key);
                    const prev = monthsWithData[idx - 1];
                    if (prev) setWinsLossesSelectedMonthKey(prev.key);
                  }}
                  aria-label="Previous month"
                  title="Previous month"
                >
                  &lt;
                </button>
                <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {selectedMonth.label}
                </div>
                <button
                  disabled={
                    monthsWithData.findIndex((m) => m.key === selectedMonth.key) >=
                    monthsWithData.length - 1
                  }
                  className="disabled:opacity-50 disabled:cursor-not-allowed p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                  onClick={() => {
                    const idx = monthsWithData.findIndex((m) => m.key === selectedMonth.key);
                    const next = monthsWithData[idx + 1];
                    if (next) setWinsLossesSelectedMonthKey(next.key);
                  }}
                  aria-label="Next month"
                  title="Next month"
                >
                  &gt;
                </button>
              </div>
            )}

            {winsLossesPeriod === 'year' && (
              <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">{selectedYear}</div>
            )}
          </div>

          <h3 className="text-lg font-semibold mb-4 text-slate-700 dark:text-slate-200 text-center">
            Wins vs Losses
          </h3>
          <div className="text-sm font-semibold text-slate-600 dark:text-slate-300 text-center mb-4">
            {winsLossesPeriod === 'month' && selectedMonth ? (
              <>
                {selectedYear}, {selectedMonth.label}{' '}
                <span className="text-green-500">{barTotals.wins}</span>
                <span className="text-slate-600 dark:text-slate-300"> vs </span>
                <span className="text-red-400">{barTotals.losses}</span>
                <span className="text-slate-600 dark:text-slate-300"> {'('}</span>
                <span className="text-slate-900 dark:text-slate-100 font-bold">
                  {winRatePercent.toFixed(1)}%
                </span>
                <span className="text-slate-600 dark:text-slate-300">{')'}</span>
              </>
            ) : (
              <>
                {selectedYear}{' '}
                <span className="text-green-500">{barTotals.wins}</span>
                <span className="text-slate-600 dark:text-slate-300"> vs </span>
                <span className="text-red-400">{barTotals.losses}</span>
                <span className="text-slate-600 dark:text-slate-300"> {'('}</span>
                <span className="text-slate-900 dark:text-slate-100 font-bold">
                  {winRatePercent.toFixed(1)}%
                </span>
                <span className="text-slate-600 dark:text-slate-300">{')'}</span>
              </>
            )}
          </div>

          <div className="h-72 w-full -mx-2 sm:mx-0">
            <ResponsiveContainer width="100%" height="100%" className="focus:outline-none focus-visible:outline-none">
              <BarChart data={barData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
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
                <YAxis tick={{ fontSize: 11, fill: chartColors.tick }} allowDecimals={false} width={40} />
                <Tooltip
                  cursor={{ fill: chartColors.cursor }}
                  contentStyle={{
                    backgroundColor: chartColors.tooltipBg,
                    borderColor: chartColors.tooltipBorder,
                  }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const wins = payload.find((p: any) => p.dataKey === 'wins')?.value as number | undefined;
                    const losses = payload.find((p: any) => p.dataKey === 'losses')?.value as
                      | number
                      | undefined;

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
                          Losses:{' '}
                          <span className="font-bold">{typeof losses === 'number' ? losses : 0}</span>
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
                    formatter={(value: any) => (typeof value === 'number' && value > 0 ? value : '')}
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
                  radius={[4, 4, 0, 0]}
                >
                  <LabelList
                    dataKey="wins"
                    position="center"
                    formatter={(value: any) => (typeof value === 'number' && value > 0 ? value : '')}
                    style={{ fill: '#16a34a', fontSize: 11, fontWeight: 700 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="h-56 w-full mt-4 -mx-2 sm:mx-0">
            <ResponsiveContainer width="100%" height="100%" className="focus:outline-none focus-visible:outline-none">
              <LineChart data={lineData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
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
                <ReferenceArea x1="dataMin" x2="dataMax" y1={0} y2={0.5} fill="#ef4444" fillOpacity={0.08} />
                <ReferenceArea x1="dataMin" x2="dataMax" y1={0.5} y2={1} fill="#22c55e" fillOpacity={0.08} />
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
                    const ratioText = total > 0 ? `${(d.winLossRatio * 100).toFixed(1)}%` : '0.0%';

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

      {placementSeries.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-3 sm:p-4">
          <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-3 text-center">
            Tournament Placements Over Time
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={placementSeries} margin={{ top: 10, right: 12, left: -8, bottom: 24 }}>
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
                  formatter={(value: any) => [`#${value}`, 'Placement']}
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
    </div>
  );
};

export default FriendStatsScreen;
