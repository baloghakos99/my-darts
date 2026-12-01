import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Shield, UserPlus, Check } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { Button } from './Button';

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
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const myActiveFriendIds = useMemo(() => {
    const friends = userProfile?.friends ?? [];
    return friends
      .filter((f: { status: string }) => f.status === 'active')
      .map((f: { userId: string }) => f.userId as string);
  }, [userProfile?.friends]);

  const loadFriendProfiles = useCallback(async () => {
    if (myActiveFriendIds.length === 0) {
      setFriendProfiles([]);
      return;
    }
    setLoadingFriends(true);
    try {
      const snaps = await Promise.all(
        myActiveFriendIds.map((uid) => getDoc(doc(db, 'users', uid)))
      );
      const profiles = snaps
        .filter((s) => s.exists())
        .map((s) => ({ id: s.id, ...s.data() } as FriendProfile));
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
