import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppSettings } from '../types';
import { stamp } from './syncMeta';
import { loadGuarded, writeGuarded } from './safeStorage';
import { setLang } from '../i18n';

export const SETTINGS_KEY = '@settings_v2';
const SETTINGS_META_KEY = '@settings_meta_v1';

// Each device keeps its own value for these.
// The AI key is a secret: it stays out of backup files, Google Drive and the sync with the computer,
// and the provider and model go with it (a provider without its key is of no use elsewhere).
export const LOCAL_SETTINGS: (keyof AppSettings)[] = [
  'theme', 'uiScale', 'uiScaleSections', 'lockEnabled', 'biometricEnabled', 'reminder', 'backup', 'language', 'voiceLanguage',
  'aiMode', 'aiStandardKey', 'aiProvider', 'aiApiKey', 'aiModel', 'aiBaseUrl',
  'widgetAskPin', 'widgetStay', 'bankInputEnabled', 'bankApps', 'subscriptionReminders',
];

const DEFAULT_SETTINGS: AppSettings = {
  currency: 'KZT',
  currencySymbol: '₸',
  currencyPosition: 'after',
  language: 'ru',
  theme: 'dark',
  startOfWeek: 1,
  showCents: false,
  startDayOfMonth: 1,
  transactionStartScreen: 'day',
  uiScale: 1,
  exchangeRates: { USD: 465, EUR: 510, RUB: 5.1, GEL: 170 },
};

type FieldTimestamps = Partial<Record<keyof AppSettings, number>>;

interface SettingsState {
  settings: AppSettings;
  fieldUpdatedAt: FieldTimestamps;
  load: () => Promise<void>;
  update: (data: Partial<AppSettings>) => void;
  replaceFromSync: (settings: AppSettings, fieldUpdatedAt: FieldTimestamps) => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  settings: DEFAULT_SETTINGS,
  fieldUpdatedAt: {},

  load: async () => {
    await loadGuarded(SETTINGS_KEY, async () => {
      const [raw, rawMeta] = await Promise.all([
        AsyncStorage.getItem(SETTINGS_KEY),
        AsyncStorage.getItem(SETTINGS_META_KEY),
      ]);
      if (!raw) return;
      const saved: Partial<AppSettings> = JSON.parse(raw);
      let fieldUpdatedAt: FieldTimestamps = rawMeta ? JSON.parse(rawMeta) : {};
      if (!rawMeta) {
        // Settings saved before sync existed: mark them as old so real edits elsewhere win,
        // while still beating another device's untouched defaults.
        for (const key of Object.keys(saved) as (keyof AppSettings)[]) fieldUpdatedAt[key] = 1;
      }
      setLang(saved.language);
      set({ settings: { ...DEFAULT_SETTINGS, ...saved }, fieldUpdatedAt });
      if (!rawMeta) return () => writeGuarded(SETTINGS_META_KEY, JSON.stringify(fieldUpdatedAt), SETTINGS_KEY);
    });
  },

  update: (data) => set(s => {
    const settings = { ...s.settings, ...data };
    if (data.language) setLang(data.language);
    const t = stamp();
    const fieldUpdatedAt = { ...s.fieldUpdatedAt };
    for (const key of Object.keys(data) as (keyof AppSettings)[]) fieldUpdatedAt[key] = t;
    writeGuarded(SETTINGS_KEY, JSON.stringify(settings));
    writeGuarded(SETTINGS_META_KEY, JSON.stringify(fieldUpdatedAt), SETTINGS_KEY);
    return { settings, fieldUpdatedAt };
  }),

  replaceFromSync: (settings, fieldUpdatedAt) => {
    writeGuarded(SETTINGS_KEY, JSON.stringify(settings));
    writeGuarded(SETTINGS_META_KEY, JSON.stringify(fieldUpdatedAt), SETTINGS_KEY);
    set({ settings, fieldUpdatedAt });
  },
}));
