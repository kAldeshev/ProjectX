import React, { useEffect, useRef, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { AppNavigator } from './src/navigation/AppNavigator';
import { useAccountsStore } from './src/store/useAccountsStore';
import { useTransactionsStore } from './src/store/useTransactionsStore';
import { useBudgetsStore } from './src/store/useBudgetsStore';
import { useSettingsStore } from './src/store/useSettingsStore';
import { useCategoriesStore } from './src/store/useCategoriesStore';
import { useNotesStore } from './src/store/useNotesStore';
import { useCategoryMemoryStore } from './src/store/useCategoryMemoryStore';
import { loadTombstones } from './src/store/syncMeta';
import { ThemeProvider } from './src/theme/ThemeContext';
import { AlertHost } from './src/components/AppAlert';
import { startSync } from './src/sync/syncClient';
import { startShared } from './src/sync/shared';
import { StorageRecovery } from './src/components/StorageRecovery';
import { useStorageHealth } from './src/store/safeStorage';
import { LockScreen, lockOnStart } from './src/components/LockScreen';
import { UndoBar } from './src/components/UndoBar';
import { applyReminders, applySubscriptionReminders } from './src/utils/reminders';
import { startBankInput } from './src/store/useBankStore';
import { runAutoOperations } from './src/utils/autoOps';
import { runAutoBackup } from './src/utils/backup';
import { checkForUpdate } from './src/utils/updates';
import { startQuickActions, quickReady } from './src/utils/quickActions';
import { markLoaded, refreshWidgets } from './src/widgets/widgetTaskHandler';
import { AppState } from 'react-native';
import { UpdateBanner } from './src/components/UpdateBanner';
import { WhatsNewModal } from './src/components/WhatsNewModal';
import { UsageConsentModal } from './src/components/UsageConsentModal';
import { loadUsage, flushUsage } from './src/utils/usage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ONBOARDING_KEY } from './src/screens/OnboardingScreen';
import { checkWhatsNew } from './src/utils/whatsNew';
import { AppScale } from './src/theme/textScale';
import { migrateBudgets } from './src/utils/budgetMigration';

export default function App() {
  const loadAccounts = useAccountsStore(s => s.load);
  const loadTransactions = useTransactionsStore(s => s.load);
  const loadBudgets = useBudgetsStore(s => s.load);
  const loadSettings = useSettingsStore(s => s.load);
  const loadCategories = useCategoriesStore(s => s.load);
  const loadNotes = useNotesStore(s => s.load);
  const language = useSettingsStore(s => s.settings.language);
  /** Saved data could not be read: the recovery screen instead of the app, and nothing is written. */
  const [unread, setUnread] = useState(false);
  const steps = useRef({ load: async () => {}, open: async () => {} });

  useEffect(() => {
    // First, so that input opened from a widget is known before the lock screen shows.
    const quick = startQuickActions();
    let opened = false;
    const load = async () => {
      await Promise.all([
        quick.first, loadTombstones(), loadAccounts(), loadTransactions(), loadBudgets(),
        loadSettings(), loadCategories(), loadNotes(), useCategoryMemoryStore.getState().load(),
      ]);
      if (useStorageHealth.getState().failed.length) setUnread(true);
      else await open();
    };
    const open = async () => {
      opened = true;
      useAccountsStore.getState().finishLoad();
      migrateBudgets();
      await lockOnStart();
      setUnread(false);
      quickReady();
      runAutoOperations();
      runAutoBackup();
      startShared();
      // After an update: «Что нового» (before the update check, which is not needed for it).
      checkWhatsNew();
      // Anonymous statistics: asked once the welcome screens are done (new users: right after them).
      AsyncStorage.getItem(ONBOARDING_KEY).then(v => loadUsage(v === 'done')).catch(() => loadUsage(false));
      // Every launch looks for a new version at once; returns to the app are throttled.
      checkForUpdate(true);
      // Widgets show the data: redraw them when it changes, and once now.
      markLoaded();
      refreshWidgets();
      useTransactionsStore.subscribe(refreshWidgets);
      useAccountsStore.subscribe(refreshWidgets);
      useBudgetsStore.subscribe(refreshWidgets);
      useCategoriesStore.subscribe(refreshWidgets);
      useSettingsStore.subscribe(refreshWidgets);
      // Scheduled reminders survive restarts, but are set again in case the system dropped them.
      const reminder = useSettingsStore.getState().settings.reminder;
      if (reminder?.enabled) applyReminders(reminder).catch(() => {});
      // The next charge moves on as operations are added.
      const { settings } = useSettingsStore.getState();
      if (settings.subscriptionReminders) applySubscriptionReminders().catch(() => {});
      startBankInput();
      startSync();
    };
    steps.current = { load, open };
    load();
    // Auto-operations due while the app sat in the background are recorded when it comes back.
    const sub = AppState.addEventListener('change', s => { if (s === 'active' && opened) { runAutoOperations(); runAutoBackup(); checkForUpdate(); flushUsage(); } });
    return () => { sub.remove(); quick.stop(); };
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
      <SafeAreaProvider>
        <ThemeProvider>
          <AppScale>
          {/* Changing the language redraws every screen with the new texts. */}
          {unread
            ? <StorageRecovery onRetry={() => steps.current.load()} onRecovered={() => steps.current.open()} />
            : <AppNavigator key={language} />}
          <UpdateBanner />
          <WhatsNewModal />
          <UsageConsentModal />
          <UndoBar />
          <LockScreen />
          <AlertHost />
          </AppScale>
        </ThemeProvider>
      </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
