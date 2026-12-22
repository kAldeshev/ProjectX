// Links from the home-screen widgets: moneycontrol://add/<mode>, moneycontrol://budgets.
//
// Input from a widget is a short session of its own (Настройки → «Виджеты»):
//   • «Спрашивать PIN-код перед вводом» on: the PIN, then the input. Off: the input at once, and
//     while the app is locked nothing but that input is shown (see quickCover, used by LockScreen);
//   • «Оставаться в приложении» on: the Операции tab after it. Off: the app goes to the background.
// The session ends when the input is closed, saved or not, whichever way of input it was.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Linking } from 'react-native';
import { StackActions } from '@react-navigation/native';
import { create } from 'zustand';
import { navigationRef } from '../components/Tour';
import { useSettingsStore } from '../store/useSettingsStore';
import { hasPin, useLockState } from './appLock';
import { canMinimize, minimizeApp } from './native';
import { flushShared } from '../sync/shared';
import { track } from './usage';

type Mode = 'add' | 'step' | 'receipt' | 'voice' | 'line' | 'fav';
interface Session {
  /** The PIN comes first. */
  ask: boolean;
  /** The input is on the screen (or was asked for). */
  opened: boolean;
  /** The input is over and the app is going to the background. */
  closing: boolean;
}

interface QuickState {
  /** The input sheet on the Операции tab that a widget asked to open. */
  pending: 'voice' | 'line' | 'fav' | null;
  /** One of those sheets is open. */
  sheet: boolean;
  /** The screen on top of the stack. */
  route: string;
  session: Session | null;
}

export const useQuickAction = create<QuickState>(() => ({ pending: null, sheet: false, route: 'Main', session: null }));

/** The input screens themselves. */
const FORMS = new Set(['AddTransaction', 'StepAdd', 'Receipt']);
/** Screens an input may lead to and come back from; they show more than the input, so a locked app asks for the PIN. */
const ASIDE = new Set(['AddAccount', 'ConnectAI', 'AiSettings']);
const FORM_ROUTE: Partial<Record<Mode, string>> = { add: 'AddTransaction', step: 'StepAdd', receipt: 'Receipt' };
/** A PIN entered long after the tap on the widget just opens the app. */
const ASK_FRESH_MS = 3 * 60_000;

/** What lies over the app: nothing, a blank sheet, or the PIN. */
export function quickCover(q: QuickState, locked: boolean): 'none' | 'blank' | 'pin' {
  const s = q.session;
  if (s?.closing) return 'blank';
  if (!locked) return s && !s.opened ? 'blank' : 'none';
  if (!s || s.ask) return 'pin';
  if (!s.opened || q.route === 'Main') return 'blank';
  return FORMS.has(q.route) ? 'none' : 'pin';
}

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const topRoute = () => {
  const st = navigationRef.isReady() ? navigationRef.getRootState() : undefined;
  return st ? st.routes[st.index ?? 0]?.name ?? 'Main' : 'Main';
};

let markReady: () => void = () => {};
let ready = new Promise<void>(r => { markReady = r; });
/** The settings and the data are loaded. */
export const quickReady = () => markReady();

let latest = 0;

const inputLink = (url: string | null | undefined): Mode | null => {
  const m = /^moneycontrol:\/\/add(?:\/([^/?#]+))?/.exec(url ?? '');
  if (!m) return null;
  return (['step', 'receipt', 'voice', 'line', 'fav'] as Mode[]).find(x => x === m[1]) ?? 'add';
};

async function handle(url: string | null | undefined) {
  if (!url) return;
  const mode = inputLink(url);
  const budgets = /^moneycontrol:\/\/budgets/.test(url);
  if (!mode && !budgets) return;
  const mine = ++latest;
  if (mode) {
    // At once, before the lock screen has a chance to show up.
    useQuickAction.setState({ session: { ask: false, opened: false, closing: false }, pending: null });
  }
  await ready;
  if (mode && mine === latest) {
    const s = useSettingsStore.getState().settings;
    if (s.widgetAskPin && s.lockEnabled && (await hasPin())) {
      const asked = Date.now();
      useQuickAction.setState({ session: { ask: true, opened: false, closing: false } });
      useLockState.getState().setLocked(true);
      await new Promise<void>(resolve => {
        const stop = useLockState.subscribe(l => { if (!l.locked) { stop(); resolve(); } });
      });
      if (mine !== latest) return;
      if (Date.now() - asked > ASK_FRESH_MS) { useQuickAction.setState({ session: null }); return; }
    }
  }
  // On a cold start the navigator appears only after the data has loaded.
  for (let i = 0; i < 100 && !navigationRef.isReady(); i++) await wait(100);
  if (mine !== latest) return;
  if (!navigationRef.isReady()) { useQuickAction.setState({ session: null }); return; }
  track('widget_open');
  if (!mode) { navigationRef.navigate('Budgets'); return; }

  const form = FORM_ROUTE[mode];
  // The same form already open (perhaps half filled in) is kept as it is.
  if (!form || topRoute() !== form) {
    navigationRef.dispatch(StackActions.popTo('Main', { screen: 'Transactions' }));
    if (form) navigationRef.dispatch(StackActions.push(form));
    else useQuickAction.setState({ pending: mode as 'voice' | 'line' | 'fav' });
  }
  useQuickAction.setState(q => ({ route: topRoute(), session: q.session && { ...q.session, opened: true } }));
}

// ── The end of the input ──────────────────────────────────────────────────────────────────────

let timer: ReturnType<typeof setTimeout> | null = null;
/** A sheet may hand over to the full form: look a moment after things settle. */
function settle() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; check(); }, 200);
}

function check() {
  const q = useQuickAction.getState();
  const s = q.session;
  if (!s?.opened || s.closing || q.pending || q.sheet || FORMS.has(q.route) || ASIDE.has(q.route)) return;
  if (q.route === 'Main') finish();
  // The user went on into the app: from here it is ordinary use.
  else useQuickAction.setState({ session: null });
}

async function finish() {
  if (useSettingsStore.getState().settings.widgetStay || !canMinimize) {
    navigationRef.dispatch(StackActions.popTo('Main', { screen: 'Transactions' }));
    useQuickAction.setState({ session: null });
    return;
  }
  useQuickAction.setState(q => ({ session: q.session && { ...q.session, closing: true } }));
  // Storage works in order: once this read is answered, the new operation is written.
  await AsyncStorage.getItem('@settings_v2').catch(() => null);
  flushShared();
  const { refreshWidgetsNow } = require('../widgets/widgetTaskHandler');
  await Promise.race([refreshWidgetsNow(), wait(600)]);
  // Out of sight, the app goes back to its usual state (locked, if it was) and is ready to be opened
  // from its icon. The timer is for the case the system kept it on the screen after all.
  const done = () => {
    sub.remove();
    clearTimeout(late);
    if (!useQuickAction.getState().session?.closing) return;
    navigationRef.dispatch(StackActions.popTo('Main', { screen: 'Transactions' }));
    useQuickAction.setState({ session: null });
  };
  const sub = AppState.addEventListener('change', s => { if (s === 'background') done(); });
  const late = setTimeout(done, 1500);
  minimizeApp();
}

/** Handles the link the app was opened with and those that arrive while it runs. */
export function startQuickActions() {
  // The app was closed but its process lived on: nothing of the last session is left.
  useQuickAction.setState({ session: null, pending: null, sheet: false });
  latest++;
  const first = Linking.getInitialURL().then(url => { handle(url); }).catch(() => {});
  const sub = Linking.addEventListener('url', e => handle(e.url));
  const offState = navigationRef.addListener('state', () => {
    const route = topRoute();
    if (route !== useQuickAction.getState().route) useQuickAction.setState({ route });
  });
  const offStore = useQuickAction.subscribe((s, p) => { if (s.route !== p.route || s.sheet !== p.sheet) settle(); });
  return { first, stop: () => { sub.remove(); offState(); offStore(); } };
}
