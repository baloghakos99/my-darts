import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Button } from './Button';
import { LogOut, Settings } from 'lucide-react';

interface ProfileScreenProps {
  setView: (view: 'profile' | 'settings' | 'game') => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({ setView }) => {
  const { user, userProfile, profileLoading, createProfile, updateProfile } = useAuth();
  const [username, setUsername] = useState(userProfile?.username || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { signOut } = useAuth();

  useEffect(() => {
    setUsername(userProfile?.username || '');
  }, [userProfile]);

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    if (!username || username.trim().length < 2) {
      setError('Username needs at least 2 characters');
      return;
    }
    if (/\s/.test(username)) {
      setError('Username cannot contain spaces.');
      return;
    }
    setSaving(true);
    try {
      if (userProfile) {
        await updateProfile({ username: username.trim() });
      } else {
        await createProfile(username.trim());
      }
    } catch (err: any) {
      setError(err?.message || 'Could not save username');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col h-full max-w-5xl mx-auto p-2 sm:p-4">
      <div className="mb-4 flex items-baseline justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Profile</h2>
          <p className="text-sm text-slate-400">Manage your account and username</p>
        </div>
        <div className="flex items-center gap-4">
          <button onClick={() => setView('settings')} className="flex flex-col items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-600 transition-colors"> 
            <Settings size={20} />
            Settings
          </button>
          <button onClick={signOut} className="flex flex-col items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-600 transition-colors"> 
            <LogOut size={20} />
            Logout
          </button>
        </div>
      </div>

      <div className="w-full bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <div className="grid grid-cols-1 gap-4">
          <div>
            <div className="text-xs text-slate-500">Email</div>
            <div className="text-sm font-medium mt-1">{user?.email}</div>
          </div>

          <form onSubmit={save} className="space-y-3">
            <div>
              <label className="text-xs text-slate-500">Username</label>
              <input value={username} onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))} className="w-full mt-1 p-2 border rounded" />
              {error && <div className="text-red-600 text-sm mt-1">{error}</div>}
            </div>

            {username !== (userProfile?.username || '') && (
              <div className="flex gap-3">
                <Button size="md" onClick={save} className="bg-green-600 text-white">{saving ? 'Saving...' : 'Save'}</Button>
                <Button variant="outline" size="md" onClick={() => setUsername(userProfile?.username || '')}>Reset</Button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};

export default ProfileScreen;
