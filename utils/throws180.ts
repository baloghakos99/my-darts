import { collection, doc, getDocs, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';

export type Throws180Profile = {
  counter180?: number;
  /** ISO timestamps of recorded 180s (match-end or manual add). */
  throws180?: string[];
};

/** Prefer the max of the legacy counter and the timestamp array. */
export const count180s = (profile?: Throws180Profile | null): number => {
  const fromCounter =
    typeof profile?.counter180 === 'number' && profile.counter180 >= 0
      ? profile.counter180
      : 0;
  const fromArray = Array.isArray(profile?.throws180) ? profile.throws180.length : 0;
  return Math.max(fromCounter, fromArray);
};

export const existingThrows180 = (profile?: Throws180Profile | null): string[] =>
  Array.isArray(profile?.throws180) ? profile.throws180.filter((t) => typeof t === 'string') : [];

export const isoFromHitTimestamp = (
  timestamp: number | undefined,
  fallbackIso: string
): string => {
  if (typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp > 0) {
    return new Date(timestamp).toISOString();
  }
  return fallbackIso;
};

export const appendThrows180 = (
  existing: string[] | undefined,
  timestamps: string[]
): string[] => [...(existing ?? []), ...timestamps];

/** Pad a throws180 array up to `targetCount` using `fillIso` for missing entries. */
export const padThrows180ToCount = (
  existing: string[],
  targetCount: number,
  fillIso: string
): string[] => {
  if (targetCount <= existing.length) return existing;
  const missing = targetCount - existing.length;
  return [...existing, ...Array.from({ length: missing }, () => fillIso)];
};

/**
 * One-shot: for every user whose counter180 is ahead of throws180, pad the
 * array with the current timestamp so historical 180s have a date.
 * Safe to re-run: already-complete arrays are left unchanged.
 */
export const backfillThrows180ForAllUsers = async (): Promise<{
  usersScanned: number;
  usersUpdated: number;
  usersSkipped: number;
  usersFailed: number;
  failedUserIds: string[];
  entriesAdded: number;
}> => {
  const snaps = await getDocs(collection(db, 'users'));
  const fillIso = new Date().toISOString();
  const failedUserIds: string[] = [];
  let usersUpdated = 0;
  let usersSkipped = 0;
  let entriesAdded = 0;

  await Promise.all(
    snaps.docs.map(async (snap) => {
      const data = snap.data() as Throws180Profile;
      const existing = existingThrows180(data);
      const target = count180s(data);
      if (target <= 0 || existing.length >= target) {
        usersSkipped += 1;
        return;
      }
      const next = padThrows180ToCount(existing, target, fillIso);
      try {
        await updateDoc(doc(db, 'users', snap.id), {
          throws180: next,
          counter180: target,
        });
        usersUpdated += 1;
        entriesAdded += next.length - existing.length;
      } catch (e) {
        console.error(`Failed to backfill throws180 for ${snap.id}:`, e);
        failedUserIds.push(snap.id);
      }
    })
  );

  return {
    usersScanned: snaps.docs.length,
    usersUpdated,
    usersSkipped,
    usersFailed: failedUserIds.length,
    failedUserIds,
    entriesAdded,
  };
};
