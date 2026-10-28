import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Button } from './Button';
import { Trash2, RefreshCw, ChevronRight } from 'lucide-react';

interface FriendsScreenProps {
  onViewFriendStats?: (friendProfile: any) => void;
}

export const FriendsScreen: React.FC<FriendsScreenProps> = ({ onViewFriendStats }) => {
  const { user, userProfile, sendFriendRequest, acceptFriendRequest, declineFriendRequest, removeFriend, refetchUserProfile } = useAuth();
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingProfiles, setPendingProfiles] = useState<any[]>([]);
  const [incomingProfiles, setIncomingProfiles] = useState<any[]>([]);
  const [friendsProfiles, setFriendsProfiles] = useState<any[]>([]);

  const fetchAllProfiles = useCallback(async () => {
    const fetchProfiles = async (friendObjects: any[], setProfiles: React.Dispatch<React.SetStateAction<any[]>>) => {
        if (!friendObjects || friendObjects.length === 0) {
            setProfiles([]);
            return;
        }
        const uids = friendObjects.map(f => f.userId);
        const promises = uids.map((uid: string) => getDoc(doc(db, 'users', uid)).then(s => s.exists() ? { id: s.id, ...s.data() } : null));
        const res = await Promise.all(promises);
        setProfiles(res.filter(Boolean) as any[]);
    };

    if (userProfile?.friends) {
      const pending = userProfile.friends.filter((f: any) => f.status === 'pending');
      const incoming = userProfile.friends.filter((f: any) => f.status === 'requested');
      const activeFriends = userProfile.friends.filter((f: any) => f.status === 'active');

      await Promise.all([
        fetchProfiles(pending, setPendingProfiles),
        fetchProfiles(incoming, setIncomingProfiles),
        fetchProfiles(activeFriends, setFriendsProfiles)
      ]);
    } else {
      setPendingProfiles([]);
      setIncomingProfiles([]);
      setFriendsProfiles([]);
    }
  }, [userProfile]);

  useEffect(() => {
    fetchAllProfiles();
  }, [fetchAllProfiles]);

  const getFriendStatus = (targetId: string) => {
    if (!userProfile?.friends) return null;
    const friend = userProfile.friends.find((f: any) => f.userId === targetId);
    return friend ? friend.status : null;
  };

  const isFriend = (targetId: string) => getFriendStatus(targetId) === 'active';
  const isRequestSent = (targetId: string) => getFriendStatus(targetId) === 'pending';
  const isRequestReceived = (targetId: string) => getFriendStatus(targetId) === 'requested';

  const doSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setResult(null);
    try {
      const q = query(collection(db, 'users'), where('username', '==', search));
      const snaps = await getDocs(q);
      if (!snaps.empty) {
        const first = snaps.docs[0];
        setResult({ id: first.id, ...first.data() });
      } else {
        setResult(null);
      }
    } catch (err) {
      console.error('Search error', err);
    } finally {
      setLoading(false);
    }
  };

  const onSendRequest = async (targetUid: string) => {
    try {
      await sendFriendRequest(targetUid);
      // optionally refresh
    } catch (e: any) {
      alert(e.message || 'Error');
    }
  };

  const onAccept = async (fromUid: string) => {
    try {
      await acceptFriendRequest(fromUid);
    } catch (e: any) {
      alert(e.message || 'Error');
    }
  };

  const onDecline = async (fromUid: string) => {
    try {
      await declineFriendRequest(fromUid);
    } catch (e: any) {
      alert(e.message || 'Error');
    }
  };

  const onRemoveFriend = async (friendUid: string) => {
    if (window.confirm('Are you sure you want to remove this friend?')) {
      try {
        await removeFriend(friendUid);
      } catch (e: any) {
        alert(e.message || 'Error');
      }
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await refetchUserProfile?.();
    setRefreshing(false);
  };

  return (
    <div className="flex flex-col h-full max-w-5xl mx-auto mt-5">
      <div className="mb-4 flex items-baseline justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Friends</h2>
          <p className="text-sm text-slate-400 dark:text-slate-500">Search users by username and manage friend requests</p>
        </div>
        <div>
          <Button variant="ghost" size="sm" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw size={16} className={`mr-2 ${refreshing ? 'animate-spin' : ''}`} /> {refreshing ? 'Refreshing...' : 'Refresh'}
          </Button>
        </div>
      </div>

      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-4">
          <h3 className="font-bold mb-2 text-slate-800 dark:text-slate-100">Find Friends</h3>
          <form onSubmit={doSearch} className="flex gap-2 mb-4">
            <input className="flex-1 p-2 border rounded bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by username" />
            <Button type="submit" disabled={loading}>{loading ? 'Searching...' : 'Search'}</Button>
          </form>
          <div className="border-t border-slate-100 dark:border-slate-700 pt-4">
            <h4 className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase mb-2">Result</h4>
            {loading && <div className="text-slate-600 dark:text-slate-300">Searching…</div>}
            {!loading && result === null && <div className="text-slate-400 dark:text-slate-500 text-sm">No user found.</div>}
            {!loading && result && (
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">{result.username || result.email}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{result.email}</div>
                </div>
                <div>
                  {result.id === user?.uid ? (
                    <div className="text-slate-400 dark:text-slate-500">This is you</div>
                  ) : isFriend(result.id) ? (
                    <div className="text-green-600">Friends</div>
                  ) : isRequestSent(result.id) ? (
                    <div className="text-slate-500 dark:text-slate-400">Request sent</div>
                  ) : isRequestReceived(result.id) ? (
                    <div className="text-slate-500 dark:text-slate-400">They requested you</div>
                  ) : (
                    <Button onClick={() => onSendRequest(result.id)}>Send Request</Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-4">
          <h3 className="font-bold mb-2 text-slate-800 dark:text-slate-100">Pending Requests</h3>
          {pendingProfiles.length === 0 && <div className="text-slate-400 dark:text-slate-500">No pending requests</div>}
          {pendingProfiles.map(p => (
            <div key={p.id} className="flex items-center justify-between py-2 border-t dark:border-slate-700 first:border-t-0">
              <div>
                <div className="font-medium text-slate-800 dark:text-slate-200">{p.username || p.email}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{p.email}</div>
              </div>
              <div className="text-slate-500 dark:text-slate-400">Request sent</div>
            </div>
          ))}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-4">
          <h3 className="font-bold mb-2 text-slate-800 dark:text-slate-100">Incoming Requests</h3>
          {incomingProfiles.length === 0 && <div className="text-slate-400 dark:text-slate-500">No incoming requests</div>}
          {incomingProfiles.map(p => (
            <div key={p.id} className="flex items-center justify-between py-2 border-t dark:border-slate-700 first:border-t-0">
              <div>
                <div className="font-medium text-slate-800 dark:text-slate-200">{p.username || p.email}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{p.email}</div>
              </div>
              <div className="flex gap-2">
                <Button onClick={() => onAccept(p.id)}>Accept</Button>
                <Button variant="outline" onClick={() => onDecline(p.id)}>Decline</Button>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-4">
          <h3 className="font-bold mb-2 text-slate-800 dark:text-slate-100">Friends</h3>
          {friendsProfiles.length === 0 && <div className="text-slate-400 dark:text-slate-500">You have no friends yet</div>}
          {friendsProfiles.map(p => (
            <div key={p.id} className="flex items-center justify-between py-2 border-t dark:border-slate-700 first:border-t-0 gap-2">
              <button
                type="button"
                onClick={() => onViewFriendStats?.(p)}
                className="flex-1 min-w-0 text-left group flex items-center justify-between gap-2 rounded-lg px-1 py-1 -mx-1 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-800 dark:text-slate-200 group-hover:text-green-700 dark:group-hover:text-green-400 truncate">
                    {p.username || p.email}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{p.email}</div>
                </div>
                <ChevronRight size={16} className="shrink-0 text-slate-300 dark:text-slate-600 group-hover:text-green-600" />
              </button>
              <button onClick={() => onRemoveFriend(p.id)} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-full transition-all" title="Remove friend">
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default FriendsScreen;
