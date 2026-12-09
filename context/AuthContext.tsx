import React, { createContext, useContext, useEffect, useState } from 'react';
import { auth, db } from '../firebase';
import { User, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut as firebaseSignOut } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp, updateDoc, arrayUnion, arrayRemove, collection, query, where, getDocs, onSnapshot } from 'firebase/firestore';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  userProfile: any | null;
  profileLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  createProfile: (username: string) => Promise<void>;
  updateProfile: (data: { username: string }) => Promise<void>;
  updateSettings: (data: Partial<{ gameViewMode: 'all-in-one' | 'tabs' | 'per-turn' | 'per-throw'; darkMode: boolean }>) => Promise<void>;
  sendFriendRequest: (targetUid: string) => Promise<void>;
  acceptFriendRequest: (fromUid: string) => Promise<void>;
  declineFriendRequest: (fromUid: string) => Promise<void>;
  removeFriend: (friendUid: string) => Promise<void>;
  /** Super-admin only: create mutual active friendships between targetUserId and each of friendIds. */
  adminForceFriendships: (targetUserId: string, friendIds: string[]) => Promise<void>;
  refetchUserProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<any | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const refetchUserProfile = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setUserProfile(null);
      return;
    }

    setProfileLoading(true);
    try {
      const ref = doc(db, 'users', currentUser.uid);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        setUserProfile({ id: snap.id, ...snap.data() });
      } else {
        setUserProfile(null);
      }
    } catch (e) {
      console.error('Error loading user profile:', e);
      setUserProfile(null);
    } finally {
      setProfileLoading(false);
    }
  };

  useEffect(() => {
    let profileUnsub: (() => void) | null = null;

    const authUnsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);

      if (profileUnsub) {
        profileUnsub();
        profileUnsub = null;
      }

      if (u) {
        setProfileLoading(true);
        const ref = doc(db, 'users', u.uid);
        profileUnsub = onSnapshot(ref, (snap) => {
          if (snap.exists()) {
            setUserProfile({ id: snap.id, ...snap.data() });
          } else {
            setUserProfile(null);
          }
          setProfileLoading(false);
        }, (e) => {
          console.error('Error loading user profile:', e);
          setUserProfile(null);
          setProfileLoading(false);
        });
      } else {
        setUserProfile(null);
      }
    });

    return () => {
      authUnsub();
      if (profileUnsub) profileUnsub();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
  };

  const signUp = async (email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    // Create an initial user doc in `users` collection (without username yet)
    try {
      const u = cred.user;
      const ref = doc(db, 'users', u.uid);
      await setDoc(ref, {
        id: u.uid,
        email: u.email,
        username: null,
        createdAt: serverTimestamp(),
        settings: { gameViewMode: 'per-throw' } // Default settings
      });
      // setUserProfile will be populated by onAuthStateChanged listener fetching the doc
    } catch (e) {
      console.error('Error creating user profile doc:', e);
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
  };

  const createProfile = async (username: string) => {
    if (!user) throw new Error('No authenticated user');

    // Check for username uniqueness
    const usersRef = collection(db, 'users');
    const q = query(usersRef, where("username", "==", username));
    const querySnapshot = await getDocs(q);
    if (!querySnapshot.empty) {
      throw new Error("Username is already in use.");
    }

    const ref = doc(db, 'users', user.uid);
    setProfileLoading(true);
    try {
      await setDoc(ref, {
        id: user.uid,
        email: user.email,
        username,
        createdAt: serverTimestamp(),
        settings: { gameViewMode: 'per-throw' }
      }, { merge: true });
      setUserProfile({ id: user.uid, email: user.email, username });
    } finally {
      setProfileLoading(false);
    }
  };

  const updateProfile = async (data: { username: string }) => {
    if (!user) throw new Error('No authenticated user');

    // If username is not changing, no need to do anything.
    if (data.username === userProfile?.username) {
      return;
    }

    // Check for username uniqueness
    const usersRef = collection(db, 'users');
    const q = query(usersRef, where("username", "==", data.username));
    const querySnapshot = await getDocs(q);
    if (!querySnapshot.empty) {
      throw new Error("Username is already in use.");
    }

    const ref = doc(db, 'users', user.uid);
    setProfileLoading(true);
    try {
      await updateDoc(ref, data);
      // Update local state optimistically
      setUserProfile((prev: any) => ({ ...prev, ...data }));
    } finally {
      setProfileLoading(false);
    }
  };

  const updateSettings = async (data: Partial<{ gameViewMode: string; darkMode: boolean }>) => {
    if (!user) throw new Error('No authenticated user');
    const ref = doc(db, 'users', user.uid);
    try {
      const updateData: Record<string, any> = {};
      Object.entries(data).forEach(([key, value]) => {
        updateData[`settings.${key}`] = value;
      });
      await updateDoc(ref, updateData);
      setUserProfile((prev: any) => ({ ...prev, settings: { ...prev?.settings, ...data } }));
    } catch (err) {
      console.error("Error updating settings:", err);
      throw err;
    }
  };

  const sendFriendRequest = async (targetUid: string) => {
    if (!user) throw new Error('Not authenticated');
    if (targetUid === user.uid) throw new Error('Cannot friend yourself');

    // Define the friend objects for sender and receiver
    const friendRequestForSender = { userId: targetUid, status: 'pending' };
    const friendRequestForReceiver = { userId: user.uid, status: 'requested' };

    const targetRef = doc(db, 'users', targetUid);
    const meRef = doc(db, 'users', user.uid);

    // Atomically add the new friend objects to both users' friends array.
    await updateDoc(targetRef, { friends: arrayUnion(friendRequestForReceiver) });
    await updateDoc(meRef, { friends: arrayUnion(friendRequestForSender) });

    // Update local profile optimistically
    setUserProfile((prev: any) => ({
      ...(prev || {}),
      friends: [...(prev?.friends || []), friendRequestForSender],
    }));
  };

  const acceptFriendRequest = async (fromUid: string) => {
    if (!user) throw new Error('Not authenticated');

    const myOldFriendObject = { userId: fromUid, status: 'requested' };
    const myNewFriendObject = { userId: fromUid, status: 'active' };

    const otherOldFriendObject = { userId: user.uid, status: 'pending' };
    const otherNewFriendObject = { userId: user.uid, status: 'active' };

    const myRef = doc(db, 'users', user.uid);
    const otherRef = doc(db, 'users', fromUid);

    // To update the status, we remove the old object and add the new one.
    await updateDoc(myRef, { friends: arrayRemove(myOldFriendObject) });
    await updateDoc(myRef, { friends: arrayUnion(myNewFriendObject) });

    await updateDoc(otherRef, { friends: arrayRemove(otherOldFriendObject) });
    await updateDoc(otherRef, { friends: arrayUnion(otherNewFriendObject) });

    // Update local profile
    setUserProfile((prev: any) => ({
      ...(prev || {}),
      friends: (prev?.friends || []).map((f: any) => f.userId === fromUid ? myNewFriendObject : f),
    }));
  };

  const declineFriendRequest = async (fromUid: string) => {
    if (!user) throw new Error('Not authenticated');

    // Receiver has status 'requested'; sender has status 'pending'
    const myFriendObject = { userId: fromUid, status: 'requested' };
    const otherFriendObject = { userId: user.uid, status: 'pending' };

    const myRef = doc(db, 'users', user.uid);
    const otherRef = doc(db, 'users', fromUid);

    await updateDoc(myRef, { friends: arrayRemove(myFriendObject) });
    await updateDoc(otherRef, { friends: arrayRemove(otherFriendObject) });
    setUserProfile((prev: any) => ({ ...(prev || {}), friends: (prev?.friends || []).filter((f: any) => f.userId !== fromUid) }));
  };

  const removeFriend = async (friendUid: string) => {
    if (!user) throw new Error('Not authenticated');

    // The friend object to remove from my 'friends' array
    const myFriendObject = { userId: friendUid, status: 'active' };
    // The friend object to remove from the other user's 'friends' array
    const otherFriendObject = { userId: user.uid, status: 'active' };

    const myRef = doc(db, 'users', user.uid);
    const otherRef = doc(db, 'users', friendUid);

    // Atomically remove the friend objects from both users' friends array.
    await updateDoc(myRef, { friends: arrayRemove(myFriendObject) });
    await updateDoc(otherRef, { friends: arrayRemove(otherFriendObject) });

    // Update local profile optimistically
    setUserProfile((prev: any) => ({
      ...(prev || {}),
      friends: (prev?.friends || []).filter((f: any) => f.userId !== friendUid),
    }));
  };

  const adminForceFriendships = async (targetUserId: string, friendIds: string[]) => {
    if (!user) throw new Error('Not authenticated');
    if (userProfile?.isSuperAdmin !== true) throw new Error('Not authorized');
    if (!targetUserId || friendIds.length === 0) return;

    const uniqueFriendIds = [...new Set(friendIds)].filter(
      (id) => id && id !== targetUserId
    );

    for (const friendId of uniqueFriendIds) {
      const targetRef = doc(db, 'users', targetUserId);
      const friendRef = doc(db, 'users', friendId);
      const [targetSnap, friendSnap] = await Promise.all([
        getDoc(targetRef),
        getDoc(friendRef),
      ]);

      if (!targetSnap.exists() || !friendSnap.exists()) {
        throw new Error('One of the selected users no longer exists.');
      }

      const targetFriends: { userId: string; status: string }[] =
        targetSnap.data()?.friends ?? [];
      const friendFriends: { userId: string; status: string }[] =
        friendSnap.data()?.friends ?? [];

      const existingOnTarget = targetFriends.find((f) => f.userId === friendId);
      const existingOnFriend = friendFriends.find((f) => f.userId === targetUserId);

      // Already mutual active friends — skip
      if (
        existingOnTarget?.status === 'active' &&
        existingOnFriend?.status === 'active'
      ) {
        continue;
      }

      if (existingOnTarget) {
        await updateDoc(targetRef, { friends: arrayRemove(existingOnTarget) });
      }
      if (existingOnFriend) {
        await updateDoc(friendRef, { friends: arrayRemove(existingOnFriend) });
      }

      await updateDoc(targetRef, {
        friends: arrayUnion({ userId: friendId, status: 'active' }),
      });
      await updateDoc(friendRef, {
        friends: arrayUnion({ userId: targetUserId, status: 'active' }),
      });
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, userProfile, profileLoading, signIn, signUp, signOut, createProfile, updateProfile, updateSettings, sendFriendRequest, acceptFriendRequest, declineFriendRequest, removeFriend, adminForceFriendships, refetchUserProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};

export default AuthContext;
