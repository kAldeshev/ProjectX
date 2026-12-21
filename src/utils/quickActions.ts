// Links from the home-screen widgets: moneycontrol://add/<mode>, moneycontrol://budgets.
import { Linking } from 'react-native';
import { create } from 'zustand';
import { navigationRef } from '../components/Tour';
import { track } from './usage';

/** The input sheet on the Операции tab that a widget asked to open. */
export const useQuickAction = create<{ pending: 'voice' | 'line' | 'fav' | null }>(() => ({ pending: null }));

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

async function handle(url: string | null | undefined) {
  if (!url) return;
  const m = /^moneycontrol:\/\/([^/?#]+)(?:\/([^/?#]+))?/.exec(url);
  if (!m) return;
  // On a cold start the navigator appears only after the data has loaded.
  for (let i = 0; i < 100 && !navigationRef.isReady(); i++) await wait(100);
  if (!navigationRef.isReady()) return;
  const [, target, mode] = m;
  track('widget_open');
  if (target === 'budgets') { navigationRef.navigate('Budgets'); return; }
  if (target !== 'add') return;
  switch (mode) {
    case 'step': navigationRef.navigate('StepAdd'); break;
    case 'receipt': navigationRef.navigate('Receipt'); break;
    case 'voice':
    case 'line':
    case 'fav':
      navigationRef.navigate('Main', { screen: 'Transactions' });
      useQuickAction.setState({ pending: mode });
      break;
    default: navigationRef.navigate('AddTransaction');
  }
}

/** Handles the link the app was opened with and those that arrive while it runs. */
export function startQuickActions() {
  Linking.getInitialURL().then(handle).catch(() => {});
  const sub = Linking.addEventListener('url', e => handle(e.url));
  return () => sub.remove();
}
