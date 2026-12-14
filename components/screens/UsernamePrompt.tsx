import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';

export const UsernamePrompt: React.FC = () => {
  const { createProfile, profileLoading, user } = useAuth();
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    if (!username || username.trim().length < 2) {
      setError('Choose a username with at least 2 characters');
      return;
    }
    try {
      await createProfile(username.trim());
    } catch (err: any) {
      setError(err?.message || 'Unable to save username');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-black/40 dark:bg-black/60 p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl shadow-md p-6">
        <h3 className="text-xl font-bold mb-2 text-slate-900 dark:text-slate-100">Welcome{user?.email ? `, ${user.email}` : ''}!</h3>
        <p className="text-sm text-slate-600 dark:text-slate-300 mb-4">Please pick a username to finish setting up your account.</p>
        <form onSubmit={submit} className="space-y-3">
          <input value={username} onChange={(e) => setUsername(e.target.value)} className="w-full p-2 border rounded bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500" placeholder="Username" />
          {error && <div className="text-red-600 text-sm">{error}</div>}
          <div className="flex gap-2">
            <button disabled={profileLoading} type="submit" className="flex-1 bg-green-600 text-white py-2 rounded hover:bg-green-700">Save</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default UsernamePrompt;
