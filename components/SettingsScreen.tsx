import React from 'react';
import { useAuth } from '../context/AuthContext';
import { Button } from './Button';

type GameViewMode = 'per-throw' | 'per-turn';

export const SettingsScreen: React.FC = () => {
  const { userProfile, updateSettings, profileLoading } = useAuth();

  // Default to 'per-throw' if no setting is saved yet.
  const currentMethod = userProfile?.settings?.gameViewMode || 'per-throw';

  const handleMethodChange = async (method: GameViewMode) => {
    if (profileLoading) return;
    try {
      await updateSettings({ gameViewMode: method });
    } catch (error) {
      console.error("Failed to update settings:", error);
      // Optionally, show an error to the user
    }
  };

  return (
    <div className="flex flex-col h-full max-w-5xl mx-auto p-2 sm:p-4">
      <div className="mb-4">
        <h2 className="text-xl font-bold text-slate-800">Settings</h2>
        <p className="text-sm text-slate-400">Customize your app experience</p>
      </div>

      <div className="w-full bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <h3 className="text-lg font-semibold text-slate-700 mb-4">Game Screen</h3>
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-600">Score Entry Method</p>
          <div
            onClick={() => handleMethodChange('per-throw')}
            className={`p-3 border rounded-lg cursor-pointer ${currentMethod === 'per-throw' ? 'bg-blue-50 border-blue-500' : 'border-slate-300'}`}
          >
            <p className="font-semibold text-slate-800">Enter Score Per Throw</p>
            <p className="text-xs text-slate-500">Use the number pad to enter the score for each of your three darts.</p>
          </div>
          {/* <div
            onClick={() => handleMethodChange('per-turn')}
            className={`p-3 border rounded-lg cursor-pointer ${currentMethod === 'per-turn' ? 'bg-blue-50 border-blue-500' : 'border-slate-300'}`}
          >
            <p className="font-semibold text-slate-800">Enter Total Score Per Turn</p>
            <p className="text-xs text-slate-500">Type the total score for your turn after all three darts are thrown.</p>
          </div> */}
        </div>
      </div>
    </div>
  );
};

export default SettingsScreen;