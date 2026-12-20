import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Shield, UserPlus, Check, Database } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui/Button';
import { recalculateAllWlByMonth } from '../../utils/wlByMonth';
import { recalculateAllTournamentResults } from '../../utils/tournamentResults';
import { recalculateAllH2h } from '../../utils/h2h';
import {
  createFinishedSessionForLocalDay,
  recalculateAllSessionStats,
  yesterdayLocalYmd,
} from '../../utils/sessionStats';
import { recalculateAllBotStats } from '../../utils/botStats';
import { backfillThrows180ForAllUsers } from '../../utils/throws180';
import { fetchUserProfilesByIds, friendIdsKey } from '../../utils/userProfiles';

type FriendProfile = {
  id: string;
  username?: string | null;
  email?: string | null;
  friends?: { userId: string; status: string }[];
};

type AdminScreenProps = {
  setView?: (view: 'settings' | 'admin') => void;
};

export const AdminScreen: React.FC<AdminScreenProps> = ({ setView }) => {
  const { user, userProfile, adminForceFriendships } = useAuth();
  const [friendProfiles, setFriendProfiles] = useState<FriendProfile[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUserFriends, setSelectedUserFriends] = useState<
    { userId: string; status: string }[]
  >([]);
  const [loadingSelected, setLoadingSelected] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [backfillingWl, setBackfillingWl] = useState(false);
  const [backfillingTournaments, setBackfillingTournaments] = useState(false);
  const [backfillingH2h, setBackfillingH2h] = useState(false);
  const [backfillingSessions, setBackfillingSessions] = useState(false);
  const [backfillingBots, setBackfillingBots] = useState(false);
  const [backfillingThrows180, setBackfillingThrows180] = useState(false);
  const [creatingRetroSession, setCreatingRetroSession] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const anyBackfillRunning =
    backfillingWl ||
    backfillingTournaments ||
    backfillingH2h ||
    backfillingSessions ||
    backfillingBots ||
    backfillingThrows180 ||
    creatingRetroSession;

  const myActiveFriendIdsKey = friendIdsKey(userProfile?.friends, 'active');
  const myActiveFriendIds = useMemo(
    () => (myActiveFriendIdsKey ? myActiveFriendIdsKey.split(',') : []),
    [myActiveFriendIdsKey]
  );

  const loadFriendProfiles = useCallback(async () => {
    if (myActiveFriendIds.length === 0) {
      setFriendProfiles([]);
      return;
    }
    setLoadingFriends(true);
    try {
      const profiles = (await fetchUserProfilesByIds(
        myActiveFriendIds
      )) as FriendProfile[];
      profiles.sort((a, b) =>
        (a.username || a.email || a.id).localeCompare(b.username || b.email || b.id)
      );
      setFriendProfiles(profiles);
    } catch (e) {
      console.error(e);
      setError('Could not load friends.');
    } finally {
      setLoadingFriends(false);
    }
  }, [myActiveFriendIds]);

  useEffect(() => {
    loadFriendProfiles();
  }, [loadFriendProfiles]);

  useEffect(() => {
    if (!selectedUserId) {
      setSelectedUserFriends([]);
      setCheckedIds(new Set());
      return;
    }

    let cancelled = false;
    const load = async () => {
      setLoadingSelected(true);
      setError(null);
      setMessage(null);
      setCheckedIds(new Set());
      try {
        const snap = await getDoc(doc(db, 'users', selectedUserId));
        if (cancelled) return;
        if (!snap.exists()) {
          setSelectedUserFriends([]);
          setError('Selected user not found.');
          return;
        }
        setSelectedUserFriends(snap.data()?.friends ?? []);
      } catch (e) {
        console.error(e);
        if (!cancelled) setError('Could not load selected user.');
      } finally {
        if (!cancelled) setLoadingSelected(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [selectedUserId]);

  const selectedUserActiveFriendIds = useMemo(() => {
    return new Set(
      selectedUserFriends
        .filter((f) => f.status === 'active')
        .map((f) => f.userId)
    );
  }, [selectedUserFriends]);

  const candidates = useMemo(() => {
    if (!selectedUserId) return [];
    return friendProfiles.filter(
      (p) =>
        p.id !== selectedUserId &&
        p.id !== user?.uid &&
        !selectedUserActiveFriendIds.has(p.id)
    );
  }, [friendProfiles, selectedUserId, selectedUserActiveFriendIds, user?.uid]);

  const selectedUser = friendProfiles.find((p) => p.id === selectedUserId) ?? null;

  const toggleChecked = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllCandidates = () => {
    setCheckedIds(new Set(candidates.map((c) => c.id)));
  };

  const clearSelection = () => setCheckedIds(new Set());

  const onSave = async () => {
    if (!selectedUserId || checkedIds.size === 0) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const ids = [...checkedIds];
      await adminForceFriendships(selectedUserId, ids);
      // Refresh selected user's friends so candidates update
      const snap = await getDoc(doc(db, 'users', selectedUserId));
      setSelectedUserFriends(snap.exists() ? snap.data()?.friends ?? [] : []);
      setCheckedIds(new Set());
      setMessage(
        `Saved: linked ${ids.length} friend${ids.length === 1 ? '' : 's'} with ${
          selectedUser?.username || selectedUser?.email || 'user'
        }.`
      );
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to save friendships.');
    } finally {
      setSaving(false);
    }
  };

  const displayName = (p: FriendProfile) => p.username || p.email || p.id;

  const handleBackfillWlByMonth = async () => {
    if (backfillingWl) return;
    if (
      !window.confirm(
        'Rebuild wlByMonth for all players from the entire matches collection? This is a one-time migration and will use many Firestore reads.'
      )
    ) {
      return;
    }
    setBackfillingWl(true);
    setError(null);
    setMessage(null);
    try {
      const { playersUpdated, playersFailed, matchesScanned, failedPlayerIds } =
        await recalculateAllWlByMonth();
      const failHint =
        playersFailed > 0
          ? ` ${playersFailed} failed (permission denied?). Publish updated firestore.rules if needed. Failed ids: ${failedPlayerIds.slice(0, 5).join(', ')}${failedPlayerIds.length > 5 ? '…' : ''}`
          : '';
      setMessage(
        `wlByMonth rebuilt for ${playersUpdated} player${playersUpdated === 1 ? '' : 's'} from ${matchesScanned} matches.${failHint} Reload Stats to see updated leaderboards.`
      );
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to rebuild wlByMonth.');
    } finally {
      setBackfillingWl(false);
    }
  };

  const handleBackfillTournamentResults = async () => {
    if (backfillingTournaments) return;
    if (
      !window.confirm(
        'Rebuild tournamentResults for all players from the entire tournaments collection? This is a one-time migration and will use many Firestore reads.'
      )
    ) {
      return;
    }
    setBackfillingTournaments(true);
    setError(null);
    setMessage(null);
    try {
      const { playersUpdated, playersFailed, tournamentsScanned, failedPlayerIds } =
        await recalculateAllTournamentResults();
      const failHint =
        playersFailed > 0
          ? ` ${playersFailed} failed (permission denied?). Publish updated firestore.rules if needed. Failed ids: ${failedPlayerIds.slice(0, 5).join(', ')}${failedPlayerIds.length > 5 ? '…' : ''}`
          : '';
      setMessage(
        `tournamentResults rebuilt for ${playersUpdated} player${playersUpdated === 1 ? '' : 's'} from ${tournamentsScanned} tournaments.${failHint} Reload Stats / Profile to see updated tournament stats.`
      );
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to rebuild tournamentResults.');
    } finally {
      setBackfillingTournaments(false);
    }
  };

  const handleBackfillH2h = async () => {
    if (backfillingH2h) return;
    if (
      !window.confirm(
        'Rebuild all h2h pair documents from 1v1 matches? This is a one-time migration and will use many Firestore reads/writes.'
      )
    ) {
      return;
    }
    setBackfillingH2h(true);
    setError(null);
    setMessage(null);
    try {
      const { pairsUpdated, pairsFailed, matchesScanned, failedPairIds } =
        await recalculateAllH2h();
      const failHint =
        pairsFailed > 0
          ? ` ${pairsFailed} failed. Publish updated firestore.rules if needed. Failed: ${failedPairIds.slice(0, 5).join(', ')}${failedPairIds.length > 5 ? '…' : ''}`
          : '';
      setMessage(
        `h2h rebuilt for ${pairsUpdated} pair${pairsUpdated === 1 ? '' : 's'} from ${matchesScanned} matches.${failHint} Reload Stats to see H2H.`
      );
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to rebuild h2h.');
    } finally {
      setBackfillingH2h(false);
    }
  };

  const handleBackfillSessionStats = async () => {
    if (backfillingSessions) return;
    if (
      !window.confirm(
        'Rebuild playerStats + pairH2h on every session from its matches? This is a one-time migration and will use many Firestore reads/writes.'
      )
    ) {
      return;
    }
    setBackfillingSessions(true);
    setError(null);
    setMessage(null);
    try {
      const { sessionsUpdated, sessionsFailed, matchesScanned, failedSessionIds } =
        await recalculateAllSessionStats();
      const failHint =
        sessionsFailed > 0
          ? ` ${sessionsFailed} failed. Failed ids: ${failedSessionIds.slice(0, 5).join(', ')}${failedSessionIds.length > 5 ? '…' : ''}`
          : '';
      setMessage(
        `Session stats rebuilt for ${sessionsUpdated} session${sessionsUpdated === 1 ? '' : 's'} (${matchesScanned} matches scanned).${failHint} Reload Stats → Sessions.`
      );
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to rebuild session stats.');
    } finally {
      setBackfillingSessions(false);
    }
  };

  const handleBackfillBotStats = async () => {
    if (backfillingBots) return;
    if (
      !window.confirm(
        'Rebuild botStats on each user from all isBotMatch matches? This is a one-time migration and will use many Firestore reads.'
      )
    ) {
      return;
    }
    setBackfillingBots(true);
    setError(null);
    setMessage(null);
    try {
      const {
        playersUpdated,
        playersFailed,
        matchesScanned,
        botMatchesFound,
        failedPlayerIds,
      } = await recalculateAllBotStats();
      const failHint =
        playersFailed > 0
          ? ` ${playersFailed} failed. Failed ids: ${failedPlayerIds.slice(0, 5).join(', ')}${failedPlayerIds.length > 5 ? '…' : ''}`
          : '';
      setMessage(
        `botStats rebuilt for ${playersUpdated} player${playersUpdated === 1 ? '' : 's'} (${botMatchesFound} bot matches of ${matchesScanned} scanned).${failHint} Reload Stats → Bots.`
      );
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to rebuild botStats.');
    } finally {
      setBackfillingBots(false);
    }
  };

  const handleBackfillThrows180 = async () => {
    if (backfillingThrows180) return;
    if (
      !window.confirm(
        'Pad throws180 on every user so historical counter180 values get a timestamp (current time)? Safe to re-run; existing dated entries are kept.'
      )
    ) {
      return;
    }
    setBackfillingThrows180(true);
    setError(null);
    setMessage(null);
    try {
      const {
        usersUpdated,
        usersFailed,
        usersScanned,
        entriesAdded,
        failedUserIds,
      } = await backfillThrows180ForAllUsers();
      const failHint =
        usersFailed > 0
          ? ` ${usersFailed} failed. Publish updated firestore.rules if needed. Failed ids: ${failedUserIds.slice(0, 5).join(', ')}${failedUserIds.length > 5 ? '…' : ''}`
          : '';
      setMessage(
        `throws180 backfilled for ${usersUpdated} of ${usersScanned} user${usersScanned === 1 ? '' : 's'} (${entriesAdded} timestamp${entriesAdded === 1 ? '' : 's'} added).${failHint}`
      );
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to backfill throws180.');
    } finally {
      setBackfillingThrows180(false);
    }
  };

  const handleCreateYesterdaySession = async () => {
    if (creatingRetroSession || !user?.uid) return;
    const ymd = yesterdayLocalYmd();
    if (
      !window.confirm(
        `Create a finished session from all untagged human matches on ${ymd} (local day)? This tags those matches and writes session aggregates.`
      )
    ) {
      return;
    }
    setCreatingRetroSession(true);
    setError(null);
    setMessage(null);
    try {
      const result = await createFinishedSessionForLocalDay({
        ymd,
        createdBy: user.uid,
      });
      setMessage(
        `Session ${result.sessionId} created for ${ymd}: ${result.playerNames.join(', ')} (${result.playerIds.length} players, ${result.matchesTagged} matches tagged of ${result.matchesScanned} scanned). Reload Stats → Sessions.`
      );
    } catch (e: any) {
      console.error(e);
      setError(e?.message || 'Failed to create yesterday session.');
    } finally {
      setCreatingRetroSession(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="mb-2 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Shield size={22} className="text-green-600" />
            Admin
          </h2>
          <p className="text-sm text-slate-400 dark:text-slate-500">
            Super admin tools
          </p>
        </div>
        {setView && (
          <Button variant="outline" onClick={() => setView('settings')} className="shrink-0">
            Back to Settings
          </Button>
        )}
      </div>

      <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <Database size={18} className="text-green-600" />
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm uppercase tracking-wider">
            Stats migration
          </h3>
        </div>
        <div className="p-4 space-y-4">
          <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Backfill monthly win/loss aggregates (`wlByMonth`) onto each user document from all historical matches.
              Run once after deploying; new matches update this automatically.
            </p>
            <Button
              variant="outline"
              onClick={handleBackfillWlByMonth}
              disabled={anyBackfillRunning}
              className="w-full sm:w-auto"
            >
              {backfillingWl ? 'Rebuilding…' : 'Rebuild wlByMonth from matches'}
            </Button>
          </div>
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Backfill tournament placements (`tournamentResults`) onto each user document from finished tournaments.
              Powers the Tournament stats table and charts without loading every tournament doc.
            </p>
            <Button
              variant="outline"
              onClick={handleBackfillTournamentResults}
              disabled={anyBackfillRunning}
              className="w-full sm:w-auto"
            >
              {backfillingTournaments ? 'Rebuilding…' : 'Rebuild tournamentResults from tournaments'}
            </Button>
          </div>
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Backfill head-to-head aggregates (`h2h` collection) from 1v1 matches. Powers the H2H tab and friend matchup cards.
            </p>
            <Button
              variant="outline"
              onClick={handleBackfillH2h}
              disabled={anyBackfillRunning}
              className="w-full sm:w-auto"
            >
              {backfillingH2h ? 'Rebuilding…' : 'Rebuild h2h from matches'}
            </Button>
          </div>
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Backfill session aggregates (`playerStats` + `pairH2h`) onto each session document so the Sessions tab needs no match reads.
            </p>
            <Button
              variant="outline"
              onClick={handleBackfillSessionStats}
              disabled={anyBackfillRunning}
              className="w-full sm:w-auto"
            >
              {backfillingSessions ? 'Rebuilding…' : 'Rebuild session stats from matches'}
            </Button>
          </div>
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Backfill vs-bot W/L (`botStats`) onto each user document from historical bot matches. Powers the Bots tab without match history.
            </p>
            <Button
              variant="outline"
              onClick={handleBackfillBotStats}
              disabled={anyBackfillRunning}
              className="w-full sm:w-auto"
            >
              {backfillingBots ? 'Rebuilding…' : 'Rebuild botStats from matches'}
            </Button>
          </div>
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Backfill `throws180` on each user so historical `counter180` values get a timestamp. Uses the current time for missing entries; already dated 180s are kept.
            </p>
            <Button
              variant="outline"
              onClick={handleBackfillThrows180}
              disabled={anyBackfillRunning}
              className="w-full sm:w-auto"
            >
              {backfillingThrows180 ? 'Backfilling…' : 'Backfill throws180 timestamps'}
            </Button>
          </div>
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Create a finished session from yesterday&apos;s untagged human matches (incl. pub-counter), tag them with `sessionId`, and fill `playerStats` / `pairH2h`.
            </p>
            <Button
              variant="outline"
              onClick={handleCreateYesterdaySession}
              disabled={anyBackfillRunning || !user?.uid}
              className="w-full sm:w-auto"
            >
              {creatingRetroSession
                ? 'Creating…'
                : `Create session from yesterday (${yesterdayLocalYmd()})`}
            </Button>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <UserPlus size={18} className="text-green-600" />
          <h3 className="font-bold text-slate-800 dark:text-slate-100 text-sm uppercase tracking-wider">
            Link friends
          </h3>
        </div>

        <div className="p-4 space-y-5">
          <div>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">
              1. Select one of your friends
            </p>
            {loadingFriends ? (
              <p className="text-sm text-slate-400">Loading friends…</p>
            ) : friendProfiles.length === 0 ? (
              <p className="text-sm text-slate-400">You have no friends yet.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {friendProfiles.map((p) => {
                  const active = selectedUserId === p.id;
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedUserId(p.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors ${
                          active
                            ? 'border-green-500 bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-300'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <span className="font-medium text-sm">{displayName(p)}</span>
                        {p.username && p.email && (
                          <span className="block text-xs text-slate-400 mt-0.5 truncate">
                            {p.email}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {selectedUserId && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-sm text-slate-600 dark:text-slate-300 mb-1">
                2. Your friends who are <span className="font-semibold">not</span> friends
                with{' '}
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {displayName(selectedUser || { id: selectedUserId })}
                </span>
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500 mb-3">
                Select who to link, then save. Friendships are created both ways.
              </p>

              {loadingSelected ? (
                <p className="text-sm text-slate-400">Loading…</p>
              ) : candidates.length === 0 ? (
                <p className="text-sm text-slate-400">
                  Everyone else among your friends is already friends with this user.
                </p>
              ) : (
                <>
                  <div className="flex gap-2 mb-3">
                    <button
                      type="button"
                      onClick={selectAllCandidates}
                      className="text-xs font-medium text-green-700 dark:text-green-400 hover:underline"
                    >
                      Select all
                    </button>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="text-xs font-medium text-slate-500 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                  <ul className="space-y-2 mb-4">
                    {candidates.map((p) => {
                      const checked = checkedIds.has(p.id);
                      return (
                        <li key={p.id}>
                          <label
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                              checked
                                ? 'border-green-500 bg-green-50 dark:bg-green-900/20'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleChecked(p.id)}
                              className="rounded border-slate-300 text-green-600 focus:ring-green-500"
                            />
                            <span className="flex-1 font-medium text-sm text-slate-800 dark:text-slate-100">
                              {displayName(p)}
                            </span>
                            {checked && (
                              <Check size={16} className="text-green-600 shrink-0" />
                            )}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  <Button
                    onClick={onSave}
                    disabled={saving || checkedIds.size === 0}
                    className="w-full sm:w-auto"
                  >
                    {saving
                      ? 'Saving…'
                      : `Save friendships (${checkedIds.size})`}
                  </Button>
                </>
              )}
            </div>
          )}

          {message && (
            <p className="text-sm text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg px-3 py-2">
              {message}
            </p>
          )}
          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </div>
      </section>
    </div>
  );
};

export default AdminScreen;
