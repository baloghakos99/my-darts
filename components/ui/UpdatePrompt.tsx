import React from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw } from 'lucide-react';

export const UpdatePrompt: React.FC = () => {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered(registration) {
      if (registration) {
        // Check for updates every 60 minutes
        setInterval(() => registration.update(), 60 * 60 * 1000);
      }
    },
  });

  if (!needRefresh) return null;

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-sm">
      <div className="flex items-center gap-3 bg-slate-900 dark:bg-slate-800 text-white rounded-xl shadow-2xl px-4 py-3 border border-slate-700">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">Update available</p>
          <p className="text-xs text-slate-400 truncate">A new version of DartCounter Pro is ready.</p>
        </div>
        <button
          onClick={() => updateServiceWorker(true)}
          className="flex items-center gap-1.5 bg-green-600 hover:bg-green-500 text-white text-xs font-bold px-3 py-2 rounded-lg shrink-0 transition-colors"
        >
          <RefreshCw size={13} />
          Update
        </button>
      </div>
    </div>
  );
};
