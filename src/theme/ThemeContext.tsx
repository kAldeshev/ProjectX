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
  primary: '#F0574D', primaryLight: '#FF7A70', primaryDark: '#C9433A', primaryBg: 'rgba(240,87,77,0.16)',
  income: '#0A84FF', incomeLight: '#409CFF', incomeBg: 'rgba(10,132,255,0.16)',
  expense: '#F0574D', expenseLight: '#FF7A70', expenseBg: 'rgba(240,87,77,0.16)',
  transfer: '#98989F', transferBg: 'rgba(152,152,159,0.16)',
  asset: '#0A84FF', liability: '#F0574D',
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
  primary: '#E5483E', primaryLight: '#F0756E', primaryDark: '#C43D35', primaryBg: 'rgba(229,72,62,0.10)',
  income: '#007AFF', incomeLight: '#3395FF', incomeBg: 'rgba(0,122,255,0.10)',
  expense: '#E5483E', expenseLight: '#F0756E', expenseBg: 'rgba(229,72,62,0.10)',
  transfer: '#8E8E93', transferBg: 'rgba(142,142,147,0.12)',
  asset: '#007AFF', liability: '#E5483E',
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
