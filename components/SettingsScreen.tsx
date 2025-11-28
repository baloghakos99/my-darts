import React from 'react';
import { useAuth } from '../context/AuthContext'; // Assuming useAuth provides settings
import { Button } from './Button';

type GameViewMode = 'all-in-one' | 'tabs' | 'per-turn';

export const SettingsScreen: React.FC = () => {
  const { userProfile, updateSettings, profileLoading } = useAuth();

  // Default to 'tabs' to match the default rendering in App.tsx
  const currentMethod = userProfile?.settings?.gameViewMode || 'per-turn';

  const handleMethodChange = async (method: GameViewMode) => {
    if (profileLoading) return;
    try {
      await updateSettings({ gameViewMode: method });
    } catch (error) {
      console.error("Failed to update settings:", error);
      // Optionally, show an error to the user
    }
  };

  const handleClearCacheAndReload = async () => {
    try {
      // 1. Unregister all service workers
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const registration of registrations) {
          await registration.unregister();
        }
      }

      // 2. Clear all caches under the site's origin
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(key => caches.delete(key)));
      }

      // 3. Alert user and force a hard reload
      alert('Cache has been cleared. The application will now reload to get the latest version.');
      window.location.reload();

    } catch (error) {
      console.error('Failed to clear cache:', error);
      alert('Could not clear cache. Please try clearing your browser data manually.');
    }
  };

  return (
    <div className="flex flex-col h-full max-w-5xl mx-auto p-2 sm:p-4">
      <div className="mb-4">
        <h2 className="text-xl font-bold text-slate-800">Settings</h2>
        <p className="text-sm text-slate-400">Customize your app experience</p>
      </div>

      <div className="w-full bg-white rounded-xl border border-slate-200 shadow-sm p-6 mb-6">
        <h3 className="text-lg font-semibold text-slate-700 mb-4">Game Screen</h3>
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-600">Score Entry Method</p>
          <div
            onClick={() => handleMethodChange('tabs')}
            className={`p-4 border-2 rounded-lg cursor-pointer transition-all ${currentMethod === 'tabs' ? 'bg-green-50 border-green-500 ring-2 ring-green-100' : 'border-slate-200 hover:border-slate-300'}`}
          >
            <p className="font-semibold text-slate-800">Tabs</p>
            <p className="text-sm text-slate-500">Switch between tabs to access doubles and triples.</p>
          </div>
          <div
            onClick={() => handleMethodChange('all-in-one')}
            className={`p-4 border-2 rounded-lg cursor-pointer transition-all ${currentMethod === 'all-in-one' ? 'bg-green-50 border-green-500 ring-2 ring-green-100' : 'border-slate-200 hover:border-slate-300'}`}
          >
            <p className="font-semibold text-slate-800">All-in-One</p>
            <p className="text-sm text-slate-500">Show all number options on a single screen.</p>
          </div>
          
          <div
            onClick={() => handleMethodChange('per-turn')}
            className={`p-4 border-2 rounded-lg cursor-pointer transition-all ${currentMethod === 'per-turn' ? 'bg-green-50 border-green-500 ring-2 ring-green-100' : 'border-slate-200 hover:border-slate-300'}`}
          >
            <p className="font-semibold text-slate-800">Enter Total Score Per Turn</p>
            <p className="text-xs text-slate-500">Type the total score for your turn after all three darts are thrown.</p>
          </div>
        </div>
      </div>

      <div className="w-full bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-slate-600">Get Latest Version</p>
            <p className="text-xs text-slate-500">If the app is not updating, clear the cache to force a refresh.</p>
          </div>
          <Button variant="destructive" onClick={handleClearCacheAndReload}>
            Clear Cache & Refresh
          </Button>
        </div>
      </div>
    </div>
  );
};

export default SettingsScreen;