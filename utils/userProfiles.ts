import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

type FriendLike = { userId: string; status: string };

const profileCache = new Map<string, { at: number; data: Record<string, unknown> & { id: string } }>();
const PROFILE_CACHE_TTL_MS = 5 * 60 * 1000;

/** Stable key so friend-list effects don't re-run on every userProfile snapshot. */
export const friendIdsKey = (
  friends: FriendLike[] | undefined,
  status: FriendLike['status']
): string => {
  if (!friends?.length) return '';
  return friends
    .filter((f) => f.status === status)
    .map((f) => f.userId)
    .sort()
    .join(',');
};

export const clearUserProfileCache = (uid?: string) => {
  if (uid) profileCache.delete(uid);
  else profileCache.clear();
};

/**
 * Load user docs by id with a short in-memory cache so Lobby/Stats/Friends
 * don't re-read the same friends on every profile churn or tab switch.
 */
export const fetchUserProfilesByIds = async (
  uids: string[]
): Promise<Array<Record<string, unknown> & { id: string }>> => {
  const unique = [...new Set(uids.filter(Boolean))];
  if (unique.length === 0) return [];

  const now = Date.now();
  const profiles = await Promise.all(
    unique.map(async (uid) => {
      const cached = profileCache.get(uid);
      if (cached && now - cached.at < PROFILE_CACHE_TTL_MS) {
        return cached.data;
      }
      const snap = await getDoc(doc(db, 'users', uid));
      if (!snap.exists()) return null;
      const data = { id: snap.id, ...snap.data() } as Record<string, unknown> & {
        id: string;
      };
      profileCache.set(uid, { at: Date.now(), data });
      return data;
    })
  );

  return profiles.filter(Boolean) as Array<Record<string, unknown> & { id: string }>;
};
