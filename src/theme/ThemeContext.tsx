import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useSettingsStore } from '../store/useSettingsStore';

// Palettes follow Apple's system colours: grouped backgrounds (black / #F2F2F7) with
// raised cards, hairline separators, and labels that step down in contrast.
// Accent colours stay 6-digit hex: screens append an alpha suffix to them.
export const darkColors = {
  scheme: 'dark' as 'dark' | 'light',
  bg: '#000000', surface: '#1C1C1E', card: '#1C1C1E', cardAlt: '#2C2C2E',
  border: '#38383A', borderLight: '#48484A',
  separator: '#2C2C2E', scrim: 'rgba(0,0,0,0.55)', fill: '#2C2C2E',
  // The accent (active tab, buttons, links) is the income blue; red is left to expenses and warnings.
  primary: '#5A97DC', primaryLight: '#7BADE6', primaryDark: '#4580C4', primaryBg: 'rgba(90,151,220,0.16)',
  // Amounts are muted a little: pure system blue and red were too loud next to each other.
  income: '#5A97DC', incomeLight: '#7BADE6', incomeBg: 'rgba(90,151,220,0.16)',
  expense: '#DC6A62', expenseLight: '#E68A83', expenseBg: 'rgba(220,106,98,0.16)',
  transfer: '#98989F', transferBg: 'rgba(152,152,159,0.16)',
  asset: '#5A97DC', liability: '#DC6A62',
  text: '#FFFFFF', textSecondary: '#98989F', textTertiary: '#636366', textDisabled: '#48484A',
  success: '#30D158', error: '#FF453A', warning: '#FF9F0A', info: '#0A84FF',
  white: '#FFFFFF', black: '#000000',
  categoryColors: ['#F0574D','#FF9F0A','#FFD60A','#30D158','#40C8E0','#0A84FF','#5E5CE6','#BF5AF2','#FF375F','#AC8E68','#64D2FF','#66D4CF'],
};

export const lightColors: typeof darkColors = {
  scheme: 'light',
  bg: '#F2F2F7', surface: '#FFFFFF', card: '#FFFFFF', cardAlt: '#EFEFF4',
  border: '#D8D8DC', borderLight: '#C6C6C8',
  separator: '#E5E5EA', scrim: 'rgba(0,0,0,0.35)', fill: '#E9E9EE',
  primary: '#2F72C4', primaryLight: '#5A90D3', primaryDark: '#255EA6', primaryBg: 'rgba(47,114,196,0.10)',
  income: '#2F72C4', incomeLight: '#5A90D3', incomeBg: 'rgba(47,114,196,0.10)',
  expense: '#C9524A', expenseLight: '#D9776F', expenseBg: 'rgba(201,82,74,0.10)',
  transfer: '#8E8E93', transferBg: 'rgba(142,142,147,0.12)',
  asset: '#2F72C4', liability: '#C9524A',
  text: '#000000', textSecondary: '#6C6C70', textTertiary: '#AEAEB2', textDisabled: '#C7C7CC',
  success: '#34C759', error: '#FF3B30', warning: '#FF9500', info: '#007AFF',
  white: '#FFFFFF', black: '#000000',
  categoryColors: ['#E5483E','#FF9500','#FFCC00','#34C759','#32ADE6','#007AFF','#5856D6','#AF52DE','#FF2D55','#A2845E','#5AC8FA','#00C7BE'],
};

export type ColorPalette = typeof darkColors;

const ThemeContext = createContext<ColorPalette>(darkColors);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSettingsStore(s => s.settings.theme);
  const systemScheme = useColorScheme();

  const colors = useMemo(() => {
    if (theme === 'light') return lightColors;
    if (theme === 'dark') return darkColors;
    // system
    return systemScheme === 'light' ? lightColors : darkColors;
  }, [theme, systemScheme]);

  return <ThemeContext.Provider value={colors}>{children}</ThemeContext.Provider>;
}

export function useColors(): ColorPalette {
  return useContext(ThemeContext);
}
