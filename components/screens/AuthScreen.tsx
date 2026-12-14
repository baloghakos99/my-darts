import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';

export const AuthScreen: React.FC = () => {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else {
        await signUp(email, password);
      }
    } catch (err: any) {
      setError(err?.message || 'Auth error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl shadow-md p-6">
        <h2 className="text-2xl font-bold mb-4 text-slate-900 dark:text-slate-100">{mode === 'login' ? 'Sign in' : 'Create account'}</h2>
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="text-sm text-slate-600 dark:text-slate-300">Email</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required className="w-full mt-1 p-2 border rounded bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500" />
          </div>
          <div>
            <label className="text-sm text-slate-600 dark:text-slate-300">Password</label>
            <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required className="w-full mt-1 p-2 border rounded bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100" />
          </div>

          {error && <div className="text-red-600 text-sm">{error}</div>}

          <div className="flex gap-2">
            <button disabled={loading} type="submit" className="flex-1 bg-green-600 text-white py-2 rounded hover:bg-green-700">{loading ? 'Please wait...' : (mode === 'login' ? 'Sign in' : 'Create account')}</button>
            <button type="button" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')} className="flex-1 border rounded py-2 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800">{mode === 'login' ? 'Create account' : 'Have account? Sign in'}</button>
          </div>
        </form>
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-4">Accounts are used to keep your matches and player data in Firestore.</p>
      </div>
    </div>
  );
};

export default AuthScreen;
