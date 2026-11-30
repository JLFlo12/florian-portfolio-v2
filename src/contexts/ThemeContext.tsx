
import React, { createContext, useContext, useEffect, useState } from 'react';

type Theme = 'dark' | 'light';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

/* Le site n'a plus qu'un thème, sombre (2026-11-27 : le mode clair passait les scènes 3D en négatif, il est retiré).
   Le contexte reste pour les composants qui le lisent ; un ancien choix « light » enregistré est oublié. */
export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme] = useState<Theme>('dark');

  useEffect(() => {
    try { localStorage.removeItem('theme'); } catch { /* stockage indisponible */ }
    document.documentElement.classList.add('dark');
  }, []);

  const toggleTheme = () => { /* plus de thème clair */ };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
