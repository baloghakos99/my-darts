
import React, { useState, useEffect, useMemo } from 'react';
import { useGame } from '../context/GameContext'; // Note: addPlayer/deletePlayer are no longer used here
import { useAuth } from '../context/AuthContext';
import { GameMode, CheckoutMode, CricketMode } from '../types';
import { Button } from './Button';
import { Users, Trophy, Plus, Trash2, Database, Download, Upload, Check, Copy, Medal, Target, ArrowRight, Zap, Scale } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

export const SetupScreen: React.FC = () => {
  const { userProfile } = useAuth();
  const { startMatch, createTournament, matchHistory, exportData, importData } = useGame();
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [mode, setMode] = useState<GameMode>(GameMode.X01_501);
  const [checkoutMode, setCheckoutMode] = useState<CheckoutMode>('Any');
  const [cricketMode, setCricketMode] = useState<CricketMode>('Standard');
  const [isTournament, setIsTournament] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [showDataModal, setShowDataModal] = useState(false);
  const [importString, setImportString] = useState('');
  const [importStatus, setImportStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [friendProfiles, setFriendProfiles] = useState<any[]>([]);

  useEffect(() => {
    const fetchFriendProfiles = async () => {
      if (!userProfile?.friends) {
        setFriendProfiles([]);
        return;
      }

      const activeFriends = userProfile.friends.filter((f: any) => f.status === 'active');
      if (activeFriends.length === 0) {
        setFriendProfiles([]);
        return;
      }

      const uids = activeFriends.map((f: any) => f.userId);
      const promises = uids.map((uid: string) => getDoc(doc(db, 'users', uid)).then(s => s.exists() ? { id: s.id, ...s.data() } : null));
      const res = await Promise.all(promises);
      setFriendProfiles(res.filter(Boolean) as any[]);
    };

    fetchFriendProfiles();
  }, [userProfile]);

  const selectablePlayers = useMemo(() => {
    if (!userProfile) {
      return friendProfiles;
    }
    // Combine current user with their friends, ensuring no duplicates.
    const allPlayers = [userProfile, ...friendProfiles];
    return Array.from(new Map(allPlayers.map(p => [p.id, p])).values());
  }, [userProfile, friendProfiles]);

  const togglePlayer = (id: string) => {
    if (selectedPlayerIds.includes(id)) {
      setSelectedPlayerIds(selectedPlayerIds.filter(pid => pid !== id));
    } else {
      // Max 4 for single match, but tournament can have more (e.g. up to 8 for logic sake, though round robin gets long)
      const limit = isTournament ? 8 : 4;
      if (selectedPlayerIds.length < limit) {
        setSelectedPlayerIds([...selectedPlayerIds, id]);
      }
    }
  };

  const handleStart = () => {
      if (isTournament) {
          // Ensure the current user is part of the tournament if they selected players
          const playerIdsForTournament = [...new Set([userProfile?.id, ...selectedPlayerIds].filter(Boolean))];
          const playersForTournament = selectablePlayers.filter(p => playerIdsForTournament.includes(p.id));
          createTournament(playersForTournament, mode, checkoutMode, cricketMode);
      } else {
        console.log('SELECTED', selectedPlayerIds)
          startMatch(selectedPlayerIds, mode, checkoutMode, cricketMode);
      }
  };

  const handleExport = () => {
      const data = exportData();
      navigator.clipboard.writeText(data).then(() => {
          alert("Data copied to clipboard! Send this to your friend.");
      });
  };

  const handleImport = () => {
      if (!importString) return;
      if (window.confirm("This will OVERWRITE your current players and history. Are you sure?")) {
          const success = importData(importString);
          if (success) {
              setImportStatus('success');
              setTimeout(() => {
                  setImportStatus('idle');
                  setImportString('');
                  setShowDataModal(false);
              }, 1500);
          } else {
              setImportStatus('error');
          }
      }
  };

  const canStart = isTournament ? selectedPlayerIds.length >= 2 : selectedPlayerIds.length > 0;
  const showCheckoutOptions = mode === GameMode.X01_301 || mode === GameMode.X01_501;
  const showCricketOptions = mode === GameMode.CRICKET;

  return (
    <div className="max-w-md mx-auto p-6 space-y-6 pb-20">
      <div className="text-center space-y-2 relative">
        <h1 className="text-4xl font-bold text-green-800 font-[Roboto_Slab]">GreenDart Pro</h1>
        <p className="text-slate-500">Setup {isTournament ? 'Tournament' : 'Match'}</p>
        <button 
            onClick={() => setShowDataModal(!showDataModal)}
            className="absolute right-0 top-0 p-2 text-slate-400 hover:text-slate-700 transition-colors"
            title="Sync / Manage Data"
        >
            <Database size={20} />
        </button>
      </div>

      {/* Data Modal */}
      {showDataModal && (
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 shadow-inner animate-in fade-in slide-in-from-top-2 space-y-4">
              <div className="flex justify-between items-center">
                  <h3 className="font-bold text-slate-700 flex items-center gap-2"><Database size={16}/> Data Sync</h3>
                  <button onClick={() => setShowDataModal(false)} className="text-slate-400 hover:text-slate-600 text-xs">Close</button>
              </div>
              
              <div className="space-y-2">
                  <p className="text-xs text-slate-500">Share your player list and stats with friends.</p>
                  <Button size="sm" variant="outline" onClick={handleExport} className="w-full flex items-center justify-center gap-2">
                      <Copy size={14} /> Copy Data to Clipboard
                  </Button>
              </div>

              <div className="border-t border-slate-200 pt-3 space-y-2">
                  <p className="text-xs font-bold text-slate-500 uppercase">Import Data</p>
                  <textarea 
                      className="w-full h-20 text-xs p-2 border border-slate-300 rounded bg-white focus:ring-2 focus:ring-green-500 focus:outline-none"
                      placeholder="Paste data code here..."
                      value={importString}
                      onChange={(e) => setImportString(e.target.value)}
                  />
                  <Button 
                    size="sm" 
                    onClick={handleImport} 
                    disabled={!importString}
                    className={`w-full ${importStatus === 'success' ? 'bg-green-600' : importStatus === 'error' ? 'bg-red-500' : 'bg-slate-800'}`}
                  >
                      {importStatus === 'success' ? <span className="flex items-center gap-2"><Check size={14}/> Imported!</span> : 
                       importStatus === 'error' ? "Invalid Data" : 
                       <span className="flex items-center gap-2"><Upload size={14}/> Import Data</span>}
                  </Button>
              </div>
          </div>
      )}

      {/* Type Toggle */}
      <div className="flex bg-slate-100 p-1 rounded-lg">
          <button 
            className={`flex-1 py-2 text-sm font-bold rounded-md transition-all ${!isTournament ? 'bg-white shadow text-green-700' : 'text-slate-500'}`}
            onClick={() => setIsTournament(false)}
          >
              Quick Match
          </button>
          <button 
            className={`flex-1 py-2 text-sm font-bold rounded-md transition-all flex items-center justify-center gap-2 ${isTournament ? 'bg-white shadow text-green-700' : 'text-slate-500'}`}
            onClick={() => setIsTournament(true)}
          >
              <Medal size={14} /> Tournament
          </button>
      </div>

      {/* Game Mode Selection */}
      <div className="space-y-3">
        <label className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Game Mode</label>
        <div className="grid grid-cols-3 gap-2">
          {Object.values(GameMode).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`py-3 px-2 rounded-lg font-bold text-sm transition-all border-2 ${
                mode === m 
                  ? 'border-green-600 bg-green-50 text-green-700 shadow-md scale-105' 
                  : 'border-transparent bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* Checkout Mode Selection (Only for 301/501) */}
      {showCheckoutOptions && (
          <div className="space-y-3 animate-in fade-in slide-in-from-top-2">
              <label className="text-sm font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                  <Target size={16} /> Checkout Rule
              </label>
              <div className="grid grid-cols-2 gap-2">
                  <button
                      onClick={() => setCheckoutMode('Any')}
                      className={`py-2 px-3 rounded-lg font-bold text-sm transition-all border-2 flex flex-col items-center ${
                          checkoutMode === 'Any'
                              ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-sm'
                              : 'border-slate-100 bg-white text-slate-400'
                      }`}
                  >
                      <span>Straight Out</span>
                      <span className="text-[10px] font-normal opacity-70">Finish on any number</span>
                  </button>
                  <button
                      onClick={() => setCheckoutMode('Double')}
                      className={`py-2 px-3 rounded-lg font-bold text-sm transition-all border-2 flex flex-col items-center ${
                          checkoutMode === 'Double'
                              ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-sm'
                              : 'border-slate-100 bg-white text-slate-400'
                      }`}
                  >
                      <span>Double Out</span>
                      <span className="text-[10px] font-normal opacity-70">Finish on Double/Bull</span>
                  </button>
              </div>
          </div>
      )}

      {/* Cricket Mode Selection (Only for Cricket) */}
      {showCricketOptions && (
          <div className="space-y-3 animate-in fade-in slide-in-from-top-2">
              <label className="text-sm font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                  <Scale size={16} /> Scoring Rule
              </label>
              <div className="grid grid-cols-2 gap-2">
                  <button
                      onClick={() => setCricketMode('Standard')}
                      className={`py-2 px-3 rounded-lg font-bold text-sm transition-all border-2 flex flex-col items-center ${
                          cricketMode === 'Standard'
                              ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-sm'
                              : 'border-slate-100 bg-white text-slate-400'
                      }`}
                  >
                      <span className="flex items-center gap-1"><Trophy size={12}/> Basic</span>
                      <span className="text-[10px] font-normal opacity-70">Points to You</span>
                  </button>
                  <button
                      onClick={() => setCricketMode('CutThroat')}
                      className={`py-2 px-3 rounded-lg font-bold text-sm transition-all border-2 flex flex-col items-center ${
                          cricketMode === 'CutThroat'
                              ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-sm'
                              : 'border-slate-100 bg-white text-slate-400'
                      }`}
                  >
                      <span className="flex items-center gap-1"><Zap size={12}/> Counter</span>
                      <span className="text-[10px] font-normal opacity-70">Points to Opponents</span>
                  </button>
              </div>
          </div>
      )}

      {/* Player Selection */}
      <div className="space-y-3">
        <div className="flex justify-between items-end">
            <label className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Select Players ({selectedPlayerIds.length}/{isTournament ? '8' : '4'})</label>
        </div>
        
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="max-h-60 overflow-y-auto p-2 space-y-2">
            {selectablePlayers.length === 0 && (
                <p className="text-center text-slate-400 py-4 text-sm">No active friends. Add friends in the Friends tab.</p>
            )}
            {selectablePlayers.map(player => (
              <div 
                key={player.id}
                onClick={() => togglePlayer(player.id)}
                className={`group flex items-center justify-between p-3 rounded-lg cursor-pointer transition-colors ${
                  selectedPlayerIds.includes(player.id)
                    ? 'bg-green-100 text-green-900'
                    : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                      selectedPlayerIds.includes(player.id) ? 'bg-green-600 text-white' : 'bg-slate-200'
                  }`}>
                    {(player.username || player.email).substring(0, 2).toUpperCase()}
                  </div>
                  <span className="font-medium">{player.username || player.email}</span>
                </div>
                <div className="flex items-center gap-2">
                    {selectedPlayerIds.includes(player.id) && <div className="w-2 h-2 rounded-full bg-green-600" />}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <Button 
        onClick={handleStart} 
        disabled={!canStart}
        className="w-full h-14 text-lg shadow-lg shadow-green-200"
      >
        {isTournament ? 'Create Tournament' : 'Start Match'}
      </Button>
      
      {/* Mini stats preview */}
      {!isTournament && matchHistory.length > 0 && (
         <div className="pt-4 border-t border-slate-200 text-center">
            <p className="text-xs text-slate-400">Matches played: {matchHistory.length}</p>
         </div>
      )}
    </div>
  );
};
