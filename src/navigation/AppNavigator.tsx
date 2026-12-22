import React, { useMemo, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StyleSheet, View } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useColors } from '../theme/ThemeContext';
import { useIsWide, CONTENT_MAX_WIDTH, FORM_MAX_WIDTH } from '../theme/layout';
import { RootStackParamList, TabParamList } from '../types';
import { haptic } from '../utils/haptics';

import { TransactionsScreen } from '../screens/TransactionsScreen';
import { ReportsScreen } from '../screens/ReportsScreen';
import { AssetsScreen } from '../screens/AssetsScreen';
import { MoreScreen } from '../screens/MoreScreen';
import { AddTransactionScreen } from '../screens/AddTransactionScreen';
import { AddAccountScreen } from '../screens/AddAccountScreen';
import { AddBudgetScreen } from '../screens/AddBudgetScreen';
import { StatisticsScreen } from '../screens/StatisticsScreen';
import { BudgetsScreen } from '../screens/BudgetsScreen';
import { CategoriesScreen } from '../screens/CategoriesScreen';
import { ImportScreen } from '../screens/ImportScreen';
import { AiSettingsScreen } from '../screens/AiSettingsScreen';
import { SyncScreen } from '../screens/SyncScreen';
import { ExportScreen } from '../screens/ExportScreen';
import { StepAddScreen } from '../screens/StepAddScreen';
import { InputMethodsScreen } from '../screens/InputMethodsScreen';
import { RemindersScreen } from '../screens/RemindersScreen';
import { SecurityScreen } from '../screens/SecurityScreen';
import { BackupScreen } from '../screens/BackupScreen';
import { FaqScreen } from '../screens/FaqScreen';
import { TextScaleScreen } from '../screens/TextScaleScreen';
import { UpdatesScreen } from '../screens/UpdatesScreen';
import { AboutScreen } from '../screens/AboutScreen';
import { LicensesScreen } from '../screens/LicensesScreen';
import { RouteScale } from '../theme/textScale';
import { SharedAccountsScreen } from '../screens/SharedAccountsScreen';
import { AskAIScreen } from '../screens/AskAIScreen';
import { ReceiptScreen } from '../screens/ReceiptScreen';
import { WidgetSettingsScreen } from '../screens/WidgetSettingsScreen';
import { SubscriptionsScreen } from '../screens/SubscriptionsScreen';
import { BankInputScreen } from '../screens/BankInputScreen';
import { BankDraftsScreen } from '../screens/BankDraftsScreen';
import { ConnectAIScreen } from '../screens/ConnectAIScreen';
import { TourOverlay, navigationRef, startTour } from '../components/Tour';
import { OnboardingScreen, ONBOARDING_KEY } from '../screens/OnboardingScreen';
import { tr } from '../i18n';
import { useIsDesktop, DesktopSidebar, DesktopTransactions, DesktopReports, DesktopOverview } from '../desktop';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

// Main lays out its own sidebar and columns; onboarding pages are sized to the whole window.
const FULL_WIDTH_ROUTES = new Set(['Main']);
// Desktop pages that lay out their own columns across the window.
const FULL_WIDTH_TABS = new Set(['Overview', 'Transactions', 'Reports']);

const styles = StyleSheet.create({
  columnOuter: { flex: 1, alignItems: 'center' },
  columnInner: { flex: 1, width: '100%' },
});

// Caps a screen's content width on wide windows; on a phone it renders the screen unchanged.
function CenteredColumn({ maxWidth, children }: { maxWidth: number; children: React.ReactNode }) {
  const colors = useColors();
  const wide = useIsWide();
  if (!wide) return <>{children}</>;
  return (
    <View style={[styles.columnOuter, { backgroundColor: colors.bg }]}>
      <View style={[styles.columnInner, { maxWidth }]}>{children}</View>
    </View>
  );
}

function MainTabs() {
  const colors = useColors();
  // The system navigation bar on Android (and the home indicator on iOS) lies under the tab bar.
  const bottomInset = useSafeAreaInsets().bottom;
  const wide = useIsWide();
  const desktop = useIsDesktop();
  // «Аналитика» is the heaviest tab: it is drawn in the background shortly after the start,
  // so the first tap on it opens a ready screen.
  const [warmReports, setWarmReports] = useState(false);
  useEffect(() => {
    if (desktop) return;
    const timer = setTimeout(() => setWarmReports(true), 1500);
    return () => clearTimeout(timer);
  }, [desktop]);
  const tabStyle = useMemo(() => (wide
    ? {
      tabBarPosition: 'left' as const,
      tabBarVariant: 'material' as const,
      tabBarLabelPosition: 'beside-icon' as const,
      // Sidebar: a heavier material than the content, separated by a hairline.
      tabBarStyle: {
        backgroundColor: colors.scheme === 'light' ? '#EBEBF0' : colors.surface,
        borderRightColor: colors.border,
        borderRightWidth: StyleSheet.hairlineWidth,
        width: 232,
        paddingTop: 20,
      },
      tabBarItemStyle: { borderRadius: 10, marginHorizontal: 10, marginVertical: 1, paddingHorizontal: 8 },
      tabBarActiveBackgroundColor: colors.primaryBg,
      tabBarLabelStyle: { fontSize: 15, fontWeight: '600' as const, letterSpacing: -0.1, marginLeft: 12 },
    }
    : {
      // Bar: chrome that recedes behind the content — near-background tone, hairline edge.
      tabBarStyle: {
        backgroundColor: colors.scheme === 'light' ? '#F9F9FB' : '#121214',
        borderTopColor: colors.border,
        borderTopWidth: StyleSheet.hairlineWidth,
        elevation: 0,
        paddingTop: 4,
        paddingBottom: 6 + bottomInset,
        height: 62 + bottomInset,
      },
      tabBarLabelStyle: { fontSize: 10, fontWeight: '600' as const, letterSpacing: 0.1 },
    }), [colors, wide, bottomInset]);

  return (
    <Tab.Navigator
      // The desktop: a sidebar with the accounts, and the operations table across the whole window.
      tabBar={desktop ? props => <DesktopSidebar {...props} /> : undefined}
      // Backspace on the desktop returns to the section opened before, not to the first one.
      backBehavior={desktop ? 'history' : 'firstRoute'}
      screenLayout={({ route, children }) => (
        <RouteScale route={route.name}>
          {desktop && FULL_WIDTH_TABS.has(route.name) ? children : <CenteredColumn maxWidth={CONTENT_MAX_WIDTH}>{children}</CenteredColumn>}
        </RouteScale>
      )}
      screenListeners={{ tabPress: () => haptic.selection() }}
      screenOptions={({ route }) => ({
        headerShown: false,
        ...tabStyle,
        ...(desktop ? { tabBarPosition: 'left' as const } : null),
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarIcon: ({ color, size }) => {
          const icons: Record<string, string> = {
            Transactions: 'receipt-long',
            Reports: 'bar-chart',
            Assets: 'account-balance-wallet',
            More: 'settings',
          };
          return <MaterialIcons name={icons[route.name] as any} size={26} color={color} />;
        },
      })}
    >
      {desktop && <Tab.Screen name="Overview" component={DesktopOverview} options={{ title: tr('Обзор') }} />}
      <Tab.Screen name="Transactions" component={desktop ? DesktopTransactions : TransactionsScreen} options={{ title: tr('Операции') }} />
      <Tab.Screen name="Reports" component={desktop ? DesktopReports : ReportsScreen} options={{ title: tr('Аналитика'), lazy: !warmReports }} />
      {desktop && <Tab.Screen name="Budgets" component={BudgetsScreen} options={{ title: tr('Бюджет / Лимит') }} />}
      <Tab.Screen name="Assets" component={AssetsScreen} options={{ title: tr('Счета') }} />
      <Tab.Screen name="More" component={MoreScreen} options={{ title: tr('Настройки') }} />
    </Tab.Navigator>
  );
}

// The app is redrawn when the language changes (App.tsx keys it by language); the open screens are kept.
let savedNavState: any;

export function AppNavigator() {
  const colors = useColors();
  const [showOnboarding, setShowOnboarding] = useState<boolean | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_KEY).then(val => {
      setShowOnboarding(val !== 'done');
    }).catch(() => setShowOnboarding(false));
  }, []);

  const navTheme = useMemo(() => ({
    dark: colors.scheme === 'dark',
    colors: {
      primary: colors.primary,
      background: colors.bg,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.primary,
    },
    fonts: DefaultTheme.fonts,
  }), [colors]);

  if (showOnboarding === null) return null;
  if (showOnboarding) {
    return <OnboardingScreen onFinish={tour => { setShowOnboarding(false); if (tour) startTour(); }} />;
  }

  return (
    <View style={{ flex: 1 }}>
    <NavigationContainer ref={navigationRef} theme={navTheme} initialState={savedNavState} onStateChange={s => { savedNavState = s; }}>
      <Stack.Navigator
        screenOptions={{ headerShown: false }}
        screenLayout={({ route, children }) => (
          <RouteScale route={route.name}>
            {FULL_WIDTH_ROUTES.has(route.name) ? children : <CenteredColumn maxWidth={FORM_MAX_WIDTH}>{children}</CenteredColumn>}
          </RouteScale>
        )}
      >
        <Stack.Screen name="Main" component={MainTabs} />
        <Stack.Screen name="AddTransaction" component={AddTransactionScreen} options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="EditTransaction" component={AddTransactionScreen} options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="AddAccount" component={AddAccountScreen} options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="EditAccount" component={AddAccountScreen} options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="AddBudget" component={AddBudgetScreen} options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="EditBudget" component={AddBudgetScreen} options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="Budgets" component={BudgetsScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="AccountTransactions" component={TransactionsScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Export" component={ExportScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Statistics" component={StatisticsScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Categories" component={CategoriesScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Import" component={ImportScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="AiSettings" component={AiSettingsScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Sync" component={SyncScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="InputMethods" component={InputMethodsScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Reminders" component={RemindersScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Security" component={SecurityScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="PersonDebts" component={TransactionsScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Backup" component={BackupScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Faq" component={FaqScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="TextScale" component={TextScaleScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Updates" component={UpdatesScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="About" component={AboutScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Licenses" component={LicensesScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="SharedAccounts" component={SharedAccountsScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="AskAI" component={AskAIScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="WidgetSettings" component={WidgetSettingsScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Subscriptions" component={SubscriptionsScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="BankInput" component={BankInputScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="BankDrafts" component={BankDraftsScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="ConnectAI" component={ConnectAIScreen} options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="Receipt" component={ReceiptScreen} options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="StepAdd" component={StepAddScreen} options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack.Navigator>
    </NavigationContainer>
    <TourOverlay />
    </View>
  );
}
