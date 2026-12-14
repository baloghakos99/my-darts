
import React, { useState } from 'react';
import { GameProvider, useGame } from './context/GameContext';
import { SetupScreen } from './components/screens/SetupScreen';
import { StatsScreen, StatsTab } from './components/screens/StatsScreen';
import { FriendStatsScreen } from './components/screens/FriendStatsScreen';
import { TournamentScreen } from './components/screens/TournamentScreen';
import { LayoutGrid, Play, BarChart2, Trophy, LogOut, User as UserIcon, Settings } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import AuthScreen from './components/screens/AuthScreen';
import UsernamePrompt from './components/screens/UsernamePrompt';
import ProfileScreen from './components/screens/ProfileScreen';
import SettingsScreen from './components/screens/SettingsScreen';
import AdminScreen from './components/screens/AdminScreen';
import { GameScreenX01Tabs } from './components/game/GameScreenX01Tabs';
import { GameScreenX01AllInOne } from './components/game/GameScreenX01AllInOne';
import { GameScreenX01PerTurn } from './components/game/GameScreenX01PerTurn';
import { GameScreenCricket } from './components/game/GameScreenCricket';
import { UpdatePrompt } from './components/ui/UpdatePrompt';

type View = 'setup' | 'game' | 'stats' | 'tournament' | 'profile' | 'friends' | 'settings' | 'friendStats' | 'admin';

const AppContent: React.FC<{ view: View; setView: (view: View) => void }> = ({ view, setView }) => {
  const { activeMatch, activeTournament, resumeMatch } = useGame();
  const { signOut, userProfile } = useAuth();
  const isSuperAdmin = userProfile?.isSuperAdmin === true;
  const [selectedFriendProfile, setSelectedFriendProfile] = useState<any | null>(null);
  const [friendStatsReturnView, setFriendStatsReturnView] = useState<View>('profile');
  const [statsTab, setStatsTab] = useState<StatsTab>('overview');
  const [friendStatsReturnStatsTab, setFriendStatsReturnStatsTab] = useState<StatsTab>('overview');
  const [h2hPlayer1, setH2hPlayer1] = useState('');
  const [h2hPlayer2, setH2hPlayer2] = useState('');

  // Auto-switch logic
  React.useEffect(() => {
      if (activeMatch && !activeMatch.isFinished) {
          setView('game');
      } else if (activeTournament && !activeMatch) {
          setView('tournament');
      }
  }, [activeMatch, activeTournament]);

  React.useEffect(() => {
    if (view === 'admin' && !isSuperAdmin) {
      setView('setup');
    }
  }, [view, isSuperAdmin, setView]);

  const openFriendStats = (friendProfile: any) => {
    if (view !== 'friendStats') {
      setFriendStatsReturnView(view);
      if (view === 'stats') {
        setFriendStatsReturnStatsTab(statsTab);
      }
    }
    setSelectedFriendProfile(friendProfile);
    setView('friendStats');
  };

  const closeFriendStats = () => {
    const returnView = friendStatsReturnView === 'friendStats' ? 'profile' : friendStatsReturnView;
    setSelectedFriendProfile(null);
    if (returnView === 'stats') {
      setStatsTab(friendStatsReturnStatsTab);
    }
    setView(returnView);
  };

  const renderView = () => {
    if (view === 'game') {
        if (!activeMatch) return <div className="text-center p-10">No active match. Go to Setup.</div>;
        // Conditionally render based on the setting

        if(activeMatch.mode === 'Cricket'){
          return <GameScreenCricket />;
        }

        if (userProfile?.settings?.gameViewMode === 'all-in-one') {
            return <GameScreenX01AllInOne />;
        } else if (userProfile?.settings?.gameViewMode === 'per-turn') {
          return <GameScreenX01PerTurn />;
        }
        return <GameScreenX01Tabs />;
    }
    if (view === 'tournament') return <TournamentScreen />;
    if (view === 'stats') {
      return (
        <StatsScreen
          onViewFriendStats={openFriendStats}
          activeTab={statsTab}
          onTabChange={setStatsTab}
          h2hPlayer1={h2hPlayer1}
          h2hPlayer2={h2hPlayer2}
          onH2hPlayersChange={(p1, p2) => {
            setH2hPlayer1(p1);
            setH2hPlayer2(p2);
          }}
        />
      );
    }
    if (view === 'friendStats') {
      if (!selectedFriendProfile) return <ProfileScreen setView={setView} onViewFriendStats={openFriendStats} />;
      return (
        <FriendStatsScreen
          friendProfile={selectedFriendProfile}
          onBack={closeFriendStats}
          onViewFriendStats={openFriendStats}
        />
      );
    }
    if (view === 'profile' || view === 'friends') {
      return <ProfileScreen setView={setView} onViewFriendStats={openFriendStats} />;
    }
    if (view === 'settings') return <SettingsScreen setView={setView} />;
    if (view === 'admin') {
      if (!isSuperAdmin) return <SetupScreen />;
      return <AdminScreen setView={setView} />;
    }
    return <SetupScreen />;
  };

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-50 font-sans">
      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto pb-20 md:pb-0">
        {renderView()}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 px-6 py-3 flex justify-around items-center z-50 md:static md:hidden">
        <button 
            onClick={() => setView('setup')}
            className={`flex flex-col items-center gap-1 text-xs font-medium ${view === 'setup' ? 'text-green-600' : 'text-slate-400 dark:text-slate-500'}`}
        >
            <LayoutGrid size={20} />
            Setup
        </button>
        
        {activeTournament && (
            <button 
              onClick={() => setView('tournament')}
              className={`flex flex-col items-center gap-1 text-xs font-medium ${view === 'tournament' ? 'text-green-600' : 'text-slate-400 dark:text-slate-500'}`}
            >
              <Trophy size={20} />
              Tourney
            </button>
        )}
        {activeMatch && !activeMatch.isFinished && (
            <button 
              onClick={() => setView('game')}
              className={`flex flex-col items-center gap-1 text-xs font-medium ${view === 'game' ? 'text-green-600' : 'text-slate-400 dark:text-slate-500'}`}
            >
                <div className={`p-2 rounded-full -mt-6 border-4 border-slate-50 dark:border-slate-900 ${view === 'game' ? 'bg-green-600 text-white' : 'bg-slate-800 dark:bg-slate-700 text-white'}`}>
                    <Play size={20} fill="currentColor" />
                </div>
                Game
            </button>
        )}

        <button 
          onClick={() => setView('stats')}
          className={`flex flex-col items-center gap-1 text-xs font-medium ${view === 'stats' ? 'text-green-600' : 'text-slate-400 dark:text-slate-500'}`}
        >
          <BarChart2 size={20} />
          Stats
        </button>
        <button onClick={() => setView('profile')} className="flex flex-col items-center gap-1 text-xs font-medium text-slate-400 dark:text-slate-500"> 
          <UserIcon size={20} />
          Profile
        </button>
      </nav>
      
      {/* Desktop Nav Header */}
      <header className="hidden md:flex items-center justify-between px-8 py-4 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 font-[Roboto_Slab] font-bold text-xl text-green-800 dark:text-green-400">
            <div className="w-8 h-8 bg-green-600 rounded-lg flex items-center justify-center text-white">D</div>
            DartCounter Pro
          </div>
          <div className="flex gap-6">
            <button onClick={() => setView('setup')} className={`font-medium hover:text-green-600 ${view === 'setup' ? 'text-green-600' : 'text-slate-500 dark:text-slate-400'}`}>Lobby</button>
            {activeTournament && (
              <button onClick={() => setView('tournament')} className={`font-medium hover:text-green-600 ${view === 'tournament' ? 'text-green-600' : 'text-slate-500 dark:text-slate-400'}`}>Tournament</button>
            )}
            {activeMatch && !activeMatch.isFinished && (
              <button onClick={() => setView('game')} className={`font-medium hover:text-green-600 ${view === 'game' ? 'text-green-600' : 'text-slate-500 dark:text-slate-400'}`}>Current Match</button>
            )}
            <button onClick={() => setView('stats')} className={`font-medium hover:text-green-600 ${view === 'stats' ? 'text-green-600' : 'text-slate-500 dark:text-slate-400'}`}>Statistics</button>
            <button onClick={() => setView('profile')} className="font-medium text-slate-500 dark:text-slate-400 hover:text-green-600">Profile</button>
            <button onClick={() => setView('friends')} className="font-medium text-slate-500 dark:text-slate-400 hover:text-green-600">Friends</button>
            <button onClick={signOut} className="font-medium text-slate-500 dark:text-slate-400 hover:text-red-600">Sign out</button>
          </div>
      </header>
    </div>
  );
};

const AuthGate: React.FC = () => {
  const { user, loading, userProfile, profileLoading } = useAuth();
  const [view, setView] = useState<View>('setup');

  if (loading) return null; // or a spinner
  if (!user) return <AuthScreen />;
  // If profile is still loading, wait
  if (profileLoading) return null;
  // If user is signed in but hasn't completed profile, show prompt
  if (!userProfile) return <UsernamePrompt />;
  // Temporary: block everyone except Kenobi during big refactor (avoids GameProvider DB listeners)
  // if (userProfile.username !== 'Kenobi') {
  //   return (
  //     <div className="min-h-screen flex items-center justify-center bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-50 text-xl font-medium">
  //       kurvanagy refaktorálás van LOL
  //     </div>
  //   );
  // }
  return (
    <GameProvider setView={setView}>
      <AppContent view={view} setView={setView} />
    </GameProvider>
  );
};

const App: React.FC = () => {
  return (
    <AuthProvider>
      <ThemeProvider>
        <AuthGate />
        <UpdatePrompt />
      </ThemeProvider>
    </AuthProvider>
  );
};

export default App;
