import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';

interface ThemeContextType {
  isDarkMode: boolean;
  toggleDarkMode: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const applyDark = (dark: boolean) => {
  if (dark) document.documentElement.classList.add('dark');
  else document.documentElement.classList.remove('dark');
};

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { userProfile, updateSettings } = useAuth();
  const initialSyncDone = useRef(false);

  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('darkMode') === 'true';
  });

  useEffect(() => {
    applyDark(isDarkMode);
  }, []);

  useEffect(() => {
    if (userProfile && !initialSyncDone.current) {
      initialSyncDone.current = true;
      const profileDark: boolean = userProfile?.settings?.darkMode ?? false;
      setIsDarkMode(profileDark);
      localStorage.setItem('darkMode', String(profileDark));
      applyDark(profileDark);
    }
  }, [userProfile]);

  const toggleDarkMode = async () => {
    const newValue = !isDarkMode;
    setIsDarkMode(newValue);
    localStorage.setItem('darkMode', String(newValue));
    applyDark(newValue);
    try {
      await updateSettings({ darkMode: newValue });
    } catch (err) {
      console.error('Failed to save dark mode preference:', err);
      // Keep the user's local choice even if the save fails
    }
  };

  return (
    <ThemeContext.Provider value={{ isDarkMode, toggleDarkMode }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
};
