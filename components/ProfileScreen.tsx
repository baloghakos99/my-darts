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
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Profile</h2>
          <p className="text-sm text-slate-400 dark:text-slate-500">Manage your account and username</p>
        </div>
        <div className="flex items-center gap-4">
          <button onClick={() => setView('settings')} className="flex flex-col items-center gap-1 text-xs font-medium text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"> 
            <Settings size={20} />
            Settings
          </button>
          <button onClick={signOut} className="flex flex-col items-center gap-1 text-xs font-medium text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"> 
            <LogOut size={20} />
            Logout
          </button>
        </div>
      </div>

      <div className="w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-6">
        <div className="grid grid-cols-1 gap-4">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Email</div>
            <div className="text-sm font-medium mt-1 text-slate-800 dark:text-slate-200">{user?.email}</div>
          </div>

          <form onSubmit={save} className="space-y-3">
            <div>
              <label className="text-xs text-slate-500 dark:text-slate-400">Username</label>
              <input value={username} onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))} className="w-full mt-1 p-2 border rounded bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100" />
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

      {userProfile && (
        <div className="w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">X01 Averages &amp; Records</h3>
          <div className="grid grid-cols-2 gap-3">
            {/* 9-dart avg — best + overall in one card */}
            {[
              { label: '9-dart Average', best: userProfile.best9DartAvg, overall: userProfile.overall9DartAvg },
              { label: '12-dart Average', best: userProfile.best12DartAvg, overall: userProfile.overall12DartAvg },
            ].map(({ label, best, overall }) => (
              <div key={label} className="bg-slate-50 dark:bg-slate-800 rounded-lg p-3 space-y-2">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-lg font-bold font-mono text-amber-500">{best != null ? best.toFixed(1) : '—'}</div>
                    <div className="text-xs text-slate-400 dark:text-slate-500">Best</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold font-mono text-blue-500">{overall != null ? overall.toFixed(1) : '—'}</div>
                    <div className="text-xs text-slate-400 dark:text-slate-500">Overall</div>
                  </div>
                </div>
              </div>
            ))}
            {/* Single-value records */}
            {[
              { label: 'Highest Throw', value: userProfile.allTimeHighestThrow },
              { label: 'Highest Checkout', value: userProfile.allTimeHighestCheckout },
            ].map(({ label, value }) => (
              <div key={label} className="bg-slate-50 dark:bg-slate-800 rounded-lg p-3">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">{label}</div>
                <div className="text-lg font-bold font-mono text-green-600">{value ?? '—'}</div>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500 italic">Averages are tracked from matches played after this feature was enabled.</p>
        </div>
      )}
    </div>
  );
};

export default ProfileScreen;
