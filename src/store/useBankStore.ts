// Draft operations made from bank notifications (Android). They wait on this phone until the user
// adds or skips them, and are not part of backups or the sync.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { Transaction } from '../types';
import { bankNative, BankNotification } from '../utils/native';
import { bankCurrency } from '../data/banks';
import { parseBankNotification } from '../utils/bankParser';
import { convert, hasRate } from '../utils/currency';
import { findCategoryInText } from '../utils/voiceParser';
import { txDate } from '../utils/txIndex';
import { useAccountsStore } from './useAccountsStore';
import { useSettingsStore } from './useSettingsStore';
import { useTransactionsStore } from './useTransactionsStore';

const KEY = '@bank_drafts_v1';
const MAX_DRAFTS = 200;
const MAX_UNKNOWN = 20;
/** The same charge told twice (a push and an update of it). */
const REPEAT_MS = 5 * 60_000;

export interface BankDraft {
  id: string;
  /** The bank app's name, and the notification as it came. */
  bank: string;
  raw: string;
  date: string;
  type: 'expense' | 'income' | 'transfer';
  amount: number;
  currency: string;
  note: string;
  categoryId: string | null;
  accountId: string;
  toAccountId?: string;
}

interface BankState {
  drafts: BankDraft[];
  /** Notifications with an amount that could not be read, to improve the rules by. */
  unknown: { id: string; bank: string; raw: string }[];
  remove: (ids: string[]) => void;
  setCategory: (id: string, categoryId: string) => void;
  clearUnknown: () => void;
}

const save = (s: Pick<BankState, 'drafts' | 'unknown'>) =>
  AsyncStorage.setItem(KEY, JSON.stringify({ drafts: s.drafts, unknown: s.unknown }));

export const useBankStore = create<BankState>((set, get) => {
  const change = (patch: Partial<Pick<BankState, 'drafts' | 'unknown'>>) => { set(patch); save(get()).catch(() => {}); };
  return {
    drafts: [], unknown: [],
    remove: ids => change({ drafts: get().drafts.filter(d => !ids.includes(d.id)) }),
    setCategory: (id, categoryId) => change({ drafts: get().drafts.map(d => (d.id === id ? { ...d, categoryId } : d)) }),
    clearUnknown: () => change({ unknown: [] }),
  };
});

function draftFrom(n: BankNotification): BankDraft | null {
  const { settings } = useSettingsStore.getState();
  const { accounts } = useAccountsStore.getState();
  const app = settings.bankApps?.find(b => b.pkg === n.pkg);
  // «$», «kr» and «¥» mean the money of the bank's country, else of the account it writes to.
  const home = bankCurrency(n.pkg) ?? accounts.find(a => a.id === app?.accountId)?.currency ?? settings.currency;
  const p = parseBankNotification(n.title, n.text, home);
  if (!p) return null;
  const byCard = p.card ? accounts.find(a => a.name.includes(p.card!)) : undefined;
  const chosen = accounts.find(a => a.id === app?.accountId);
  const accountId = (byCard ?? chosen ?? accounts.find(a => a.isDefault) ?? accounts[0])?.id ?? '';
  // Cash from a machine is a transfer to the cash account, when there is one to choose.
  const cash = accounts.filter(a => a.type === 'cash');
  const toCash = p.cash && cash.length === 1 && cash[0].id !== accountId;
  return {
    id: n.id, bank: app?.label ?? n.pkg, raw: [n.title, n.text].filter(Boolean).join('\n'), date: new Date(n.time).toISOString(),
    type: toCash ? 'transfer' : p.type, amount: p.amount, currency: p.currency, note: p.note, accountId,
    categoryId: toCash ? null : findCategoryInText(p.note, p.type),
    ...(toCash ? { toAccountId: cash[0].id } : {}),
  };
}

/** Reads what the notification service has gathered. Safe to call often. */
export async function readBankNotifications(): Promise<void> {
  if (!bankNative || !useSettingsStore.getState().settings.bankInputEnabled) return;
  const items = bankNative.readBankNotifications();
  if (!items.length) return;
  const { drafts, unknown } = useBankStore.getState();
  const known = new Set([...drafts.map(d => d.id), ...unknown.map(u => u.id)]);
  const added: BankDraft[] = [];
  const strange: BankState['unknown'] = [];
  for (const n of items) {
    if (known.has(n.id)) continue;
    const d = draftFrom(n);
    if (!d) {
      const bank = useSettingsStore.getState().settings.bankApps?.find(b => b.pkg === n.pkg)?.label ?? n.pkg;
      strange.push({ id: n.id, bank, raw: [n.title, n.text].filter(Boolean).join('\n') });
      continue;
    }
    const same = [...drafts, ...added].some(x => x.bank === d.bank && x.type === d.type && x.amount === d.amount && x.currency === d.currency
      && x.note === d.note && Math.abs(Date.parse(x.date) - Date.parse(d.date)) < REPEAT_MS);
    if (!same) added.push(d);
  }
  const next = { drafts: [...added.reverse(), ...drafts].slice(0, MAX_DRAFTS), unknown: [...strange.reverse(), ...unknown].slice(0, MAX_UNKNOWN) };
  // Saved first and only then removed from the inbox, so nothing is lost in between.
  await save(next);
  useBankStore.setState(next);
  bankNative.removeBankNotifications(items.map(n => n.id));
}

/** An operation already recorded that looks like this draft: the same money within a day. */
export function lookalike(d: BankDraft, list: Transaction[]): Transaction | undefined {
  const at = Date.parse(d.date);
  const main = useSettingsStore.getState().settings.currency;
  return list.find(t => t.type === d.type && Math.abs(txDate(t).getTime() - at) < 86400_000
    && ((t.amount === d.amount && (t.currency ?? main) === d.currency) || (t.origAmount === d.amount && t.origCurrency === d.currency)));
}

/** The draft as a new operation; null while something is missing (a category, an account, a rate). */
export function draftToOperation(d: BankDraft): Omit<Transaction, 'id'> | null {
  const { settings } = useSettingsStore.getState();
  const { accounts } = useAccountsStore.getState();
  const account = accounts.find(a => a.id === d.accountId);
  if (!account || (d.type !== 'transfer' && !d.categoryId)) return null;
  const cur = account.currency || settings.currency;
  if (!hasRate(d.currency, settings) || !hasRate(cur, settings)) return null;
  const amount = Math.round(convert(d.amount, d.currency, cur) * 100) / 100;
  const to = d.type === 'transfer' ? accounts.find(a => a.id === d.toAccountId) : undefined;
  if (d.type === 'transfer' && !to) return null;
  const toCur = to ? to.currency || settings.currency : cur;
  return {
    type: d.type, amount, categoryId: d.type === 'transfer' ? '' : d.categoryId!, accountId: account.id, toAccountId: to?.id,
    currency: cur !== settings.currency ? cur : undefined,
    toAmount: toCur !== cur ? convert(amount, cur, toCur) : undefined,
    ...(d.currency !== cur ? { origAmount: d.amount, origCurrency: d.currency } : {}),
    note: d.note, detail: '', date: d.date, tags: [], recurring: 'none', createdAt: new Date().toISOString(),
  };
}

export function addDraft(d: BankDraft): boolean {
  const op = draftToOperation(d);
  if (!op) return false;
  useTransactionsStore.getState().add(op);
  useBankStore.getState().remove([d.id]);
  return true;
}

/** Tells the phone's service which apps to listen to: none while the feature is off. */
export function applyBankApps() {
  const { bankInputEnabled, bankApps } = useSettingsStore.getState().settings;
  bankNative?.setBankApps(bankInputEnabled ? (bankApps ?? []).map(b => b.pkg) : []);
}

/** Called once the data is loaded. */
export async function startBankInput() {
  if (!bankNative) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) useBankStore.setState(JSON.parse(raw));
  } catch {}
  applyBankApps();
  readBankNotifications().catch(() => {});
}

AppState.addEventListener('change', s => { if (s === 'active') readBankNotifications().catch(() => {}); });
