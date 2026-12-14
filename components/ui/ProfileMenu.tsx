import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';

export const ProfileMenu: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { user, userProfile, profileLoading, createProfile } = useAuth();
  const [username, setUsername] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    setSaving(true);
    try {
      await createProfile(username.trim());
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save username');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md bg-white rounded-xl shadow-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">Profile</h3>
          <button onClick={onClose} className="text-slate-500">Close</button>
        </div>

        <div className="space-y-3">
          <div>
            <div className="text-xs text-slate-500">Email</div>
            <div className="text-sm font-medium">{user?.email}</div>
          </div>

          <form onSubmit={save} className="space-y-3">
            <label className="text-xs text-slate-500">Username</label>
            <input value={username} onChange={(e) => setUsername(e.target.value)} className="w-full p-2 border rounded" />
            {error && <div className="text-red-600 text-sm">{error}</div>}
            <div className="flex gap-2">
              <button type="submit" disabled={saving || profileLoading} className="flex-1 bg-green-600 text-white py-2 rounded">{saving ? 'Saving...' : 'Save'}</button>
              <button type="button" onClick={onClose} className="flex-1 border rounded py-2">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ProfileMenu;
