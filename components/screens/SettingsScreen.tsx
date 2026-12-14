import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Button } from '../ui/Button';
import { Moon, Sun, Shield } from 'lucide-react';
// import { Flame } from 'lucide-react';
// import { recalculateAllWinStreaks } from '../../utils/winStreak';

type GameViewMode = 'all-in-one' | 'tabs' | 'per-turn';

type SettingsScreenProps = {
  setView: (view: 'admin' | 'settings') => void;
};

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ setView }) => {
  const { userProfile, updateSettings, profileLoading } = useAuth();
  const { isDarkMode, toggleDarkMode } = useTheme();
  // const [recalculatingStreaks, setRecalculatingStreaks] = useState(false);

  const isSuperAdmin = userProfile?.isSuperAdmin === true;
  const currentMethod = userProfile?.settings?.gameViewMode || 'per-turn';

  const handleMethodChange = async (method: GameViewMode) => {
    if (profileLoading) return;
    try {
      await updateSettings({ gameViewMode: method });
    } catch (error) {
      console.error("Failed to update settings:", error);
    }
  };

  const handleClearCacheAndReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const registration of registrations) {
          await registration.unregister();
        }
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(key => caches.delete(key)));
      }
      alert('Cache has been cleared. The application will now reload to get the latest version.');
      window.location.reload();
    } catch (error) {
      console.error('Failed to clear cache:', error);
      alert('Could not clear cache. Please try clearing your browser data manually.');
    }
  };

  // const handleRecalculateWinStreaks = async () => {
  //   if (recalculatingStreaks) return;
  //   setRecalculatingStreaks(true);
  //   try {
  //     const { playersUpdated } = await recalculateAllWinStreaks();
  //     alert(`Win streaks recalculated for ${playersUpdated} player${playersUpdated === 1 ? '' : 's'}.`);
  //   } catch (error) {
  //     console.error('Failed to recalculate win streaks:', error);
  //     alert('Could not recalculate win streaks. Check the console for details.');
  //   } finally {
  //     setRecalculatingStreaks(false);
  //   }
  // };

  return (
    <div className="flex flex-col h-full max-w-5xl mx-auto p-2 sm:p-4">
      <div className="mb-4">
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Settings</h2>
        <p className="text-sm text-slate-400 dark:text-slate-500">Customize your app experience</p>
      </div>

      {/* Dark Mode Toggle */}
      <div className="w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-6 mb-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2">
              {isDarkMode ? <Moon size={16} className="text-slate-400" /> : <Sun size={16} className="text-yellow-500" />}
              Dark Mode
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Switch between light and dark theme</p>
          </div>
          <button
            onClick={toggleDarkMode}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 ${
              isDarkMode ? 'bg-green-600' : 'bg-slate-200 dark:bg-slate-700'
            }`}
            role="switch"
            aria-checked={isDarkMode}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-md transition-transform ${
                isDarkMode ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Game Screen */}
      <div className="w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-6 mb-6">
        <h3 className="text-lg font-semibold text-slate-700 dark:text-slate-200 mb-4">Game Screen</h3>
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Score Entry Method</p>
          <div
            onClick={() => handleMethodChange('tabs')}
            className={`p-4 border-2 rounded-lg cursor-pointer transition-all ${
              currentMethod === 'tabs'
                ? 'bg-green-50 dark:bg-green-900/30 border-green-500 ring-2 ring-green-100 dark:ring-green-900/50'
                : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500'
            }`}
          >
            <p className="font-semibold text-slate-800 dark:text-slate-100">Tabs</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">Switch between tabs to access doubles and triples.</p>
          </div>
          <div
            onClick={() => handleMethodChange('all-in-one')}
            className={`p-4 border-2 rounded-lg cursor-pointer transition-all ${
              currentMethod === 'all-in-one'
                ? 'bg-green-50 dark:bg-green-900/30 border-green-500 ring-2 ring-green-100 dark:ring-green-900/50'
                : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500'
            }`}
          >
            <p className="font-semibold text-slate-800 dark:text-slate-100">All-in-One</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">Show all number options on a single screen.</p>
          </div>
          <div
            onClick={() => handleMethodChange('per-turn')}
            className={`p-4 border-2 rounded-lg cursor-pointer transition-all ${
              currentMethod === 'per-turn'
                ? 'bg-green-50 dark:bg-green-900/30 border-green-500 ring-2 ring-green-100 dark:ring-green-900/50'
                : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500'
            }`}
          >
            <p className="font-semibold text-slate-800 dark:text-slate-100">Enter Total Score Per Turn</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Type the total score for your turn after all three darts are thrown.</p>
          </div>
        </div>
      </div>

      {/* Win streaks — temporarily hidden
      <div className="w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-6 mb-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <Flame size={16} className="text-orange-500" />
              Win Streaks
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Recalculate best and current win streaks from all 1v1 X01 / winner-only match history.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={handleRecalculateWinStreaks}
            disabled={recalculatingStreaks}
            className="shrink-0"
          >
            {recalculatingStreaks ? 'Recalculating…' : 'Recalculate win streaks'}
          </Button>
        </div>
      </div>
      */}

      {/* Cache */}
      <div className="w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-6 mb-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Get Latest Version</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">If the app is not updating, clear the cache to force a refresh.</p>
          </div>
          <Button variant="destructive" onClick={handleClearCacheAndReload}>
            Clear Cache & Refresh
          </Button>
        </div>
      </div>

      {isSuperAdmin && (
        <div className="w-full bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <Shield size={16} className="text-green-600" />
                Admin
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Open super admin tools
              </p>
            </div>
            <Button variant="outline" onClick={() => setView('admin')} className="shrink-0">
              Open Admin
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default SettingsScreen;
