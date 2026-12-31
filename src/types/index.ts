/**
 * 'adjustment' is a balance correction that is neither income nor expense: its amount is signed
 * (plus raises the balance, minus lowers it) and it stays out of every income and expense total.
 */
export type TransactionType = 'income' | 'expense' | 'transfer' | 'adjustment';
export type AccountType = 'cash' | 'card' | 'savings' | 'investment' | 'loan' | 'debt' | 'other';
export type AccountGroupType = 'wallet' | 'bank' | 'deposit' | 'investment' | 'loan' | 'other';
export type CategoryType = 'income' | 'expense';
export type BudgetPeriod = 'weekly' | 'monthly' | 'yearly';
export type BudgetMode = 'limit' | 'budget' | 'combined';
export type AssetType = 'asset' | 'liability';

export interface AccountGroup {
  id: string;
  name: string;
  type: AccountGroupType;
  sortOrder: number;
  updatedAt?: number;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  groupId: string;
  assetType: AssetType;
  // Derived: openingBalance + effect of all transactions. Never synced.
  balance: number;
  openingBalance: number;
  currency: string;
  color: string;
  icon: string;
  isDefault: boolean;
  includeInTotal: boolean;
  note: string;
  sortOrder: number;
  createdAt: string;
  updatedAt?: number;
  /** A shared account (see src/sync/shared.ts): its id in the cloud and this person's role. */
  shared?: { id: string; role: 'owner' | 'member' };
}

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  parentId?: string;
  icon: string;
  color: string;
  isCustom?: boolean;
  sortOrder?: number;
  /** A deleted built-in category: hidden from lists, still shown on old operations. */
  hidden?: boolean;
  /** A mandatory monthly payment (rent, loan, phone), expense categories only. Works in every
   *  budget mode: reserved in the limit and counted in «free until income» and the forecast. */
  mandatory?: boolean;
  /** The payment's usual amount; used while nothing has been paid in the category this month. */
  mandatoryAmount?: number;
  /** The day of the month it is due (1–31). */
  mandatoryDay?: number;
  updatedAt?: number;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  categoryId: string;
  accountId: string;
  toAccountId?: string;
  note: string;
  detail: string;
  date: string;
  photoUri?: string;
  tags: string[];
  createdAt: string;
  recurring?: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  isFavorite?: boolean;
  /**
   * A refund: an expense in the purchase's category that gives money back, so it lowers
   * that category's spending (see signedAmount) and raises the account balance.
   */
  isRefund?: boolean;
  /** For a refund: the expense it gives money back for. */
  refundOf?: string;
  /**
   * For an auto-operation (recurring ≠ 'none'): the date of the next copy to create.
   * Copies already created stay as they are when the schedule changes.
   */
  recurringNext?: string;
  /** For a copy created by an auto-operation: that operation's id. */
  autoFrom?: string;
  /** The account's name, kept when the account is deleted: its operations stay under it. */
  accountName?: string;
  /** The same for the account a transfer goes to. */
  toAccountName?: string;
  /** For an operation on a debt account: who owes or is owed. */
  person?: string;
  /** The account's currency when it differs from the main one (amount is in it). */
  currency?: string;
  /** A transfer between accounts in different currencies: what arrives, in the receiving account's currency. */
  toAmount?: number;
  /** The amount as typed, when it was in another currency and converted to the account's one. */
  origAmount?: number;
  origCurrency?: string;
  /** On a shared account: who added the operation (Firebase uid; see src/sync/shared.ts). */
  authorUid?: string;
  /**
   * When it reached this phone from a shared account or a backup, if later than updatedAt:
   * the sync with the computer sends it by this time. Stays on this device.
   */
  receivedAt?: number;
  updatedAt?: number;
}

export interface Budget {
  id: string;
  categoryId: string;
  limit: number;
  period: BudgetPeriod;
  rollover: boolean;
  /** Older versions kept mandatory payments on budgets; moved to the category on load (see migrateMandatory). */
  mandatory?: boolean;
  dueDay?: number;
  /** Amounts by month from the Excel budget plan, 'YYYY-MM' → amount; other months use `limit`. */
  months?: Record<string, number>;
  createdAt: string;
  updatedAt?: number;
}

export interface AppSettings {
  currency: string;
  currencySymbol: string;
  currencyPosition: 'before' | 'after';
  language: string;
  /** Speech recognition: Russian, English, or both at once (switching mid-sentence). */
  /** A speech tag such as 'ru-RU' (older versions kept 'ru', 'en'… or 'auto': read as the interface language). */
  voiceLanguage?: string;
  theme: 'dark' | 'light' | 'system';
  startOfWeek: 0 | 1;
  defaultAccountId?: string;
  showCents: boolean;
  startDayOfMonth: number;
  transactionStartScreen: 'day' | 'calendar';
  /** «Без ИИ», «Стандартный ИИ» (free models through the user's own OpenRouter sign-in) or a provider with its key.
   *  Not set (older versions): by whether a key is saved. */
  aiMode?: 'off' | 'standard' | 'own';
  /** The key OpenRouter gave after the user signed in there («Стандартный ИИ»). */
  aiStandardKey?: string;
  aiProvider?: 'openai' | 'anthropic' | 'openrouter' | 'google' | 'nvidia' | 'groq' | 'custom';
  aiApiKey?: string;
  aiModel?: string;
  aiBaseUrl?: string;
  uiScale?: number;
  /** Text size per section; a missing one follows uiScale. */
  uiScaleSections?: Partial<Record<'operations' | 'analytics' | 'accounts' | 'settings', number>>;
  exchangeRates?: Record<string, number>;
  /** Extra currencies the user added besides the main one. */
  currencies?: string[];
  ratesUpdatedAt?: string;
  /** The «+» button with the full form on the Операции tab (on unless turned off; one way of input always stays on). */
  formInputEnabled?: boolean;
  /** The step-by-step add button on the Операции tab (on unless turned off). */
  stepInputEnabled?: boolean;
  /** The voice input button on the Операции tab (on unless turned off). */
  voiceInputEnabled?: boolean;
  /** The favourites star (ready-made operations) on the Операции tab (on unless turned off). */
  favoritesEnabled?: boolean;
  /** Add buttons on «Операции»: each on its own (default) or all behind one «+». */
  inputButtonsMode?: 'separate' | 'menu';
  /** After an operation is added, changed or deleted, offer to undo it for a few seconds. */
  undoEnabled?: boolean;
  /** Vibration on presses and saves (on unless turned off). */
  vibrationEnabled?: boolean;
  /** Ask for the PIN when the app opens (the PIN itself is kept apart, on this device only). */
  lockEnabled?: boolean;
  /** Let the fingerprint or face unlock the app instead of the PIN. */
  biometricEnabled?: boolean;
  /** When to remind the user to record the day's spending. */
  reminder?: ReminderSettings;
  /** Days of the month the income (salary) arrives, e.g. [10, 25]. */
  incomeDays?: number[];
  /** The usual amount of one income payment, for the end-of-month forecast (optional). */
  incomeAmount?: number;
  /** The forecast of money at hand runs to: the month's end (default), the first income after it, or a day of the next month. */
  forecastTo?: 'monthEnd' | 'income' | 'day';
  /** For forecastTo 'day': the day of the next month (1–28). */
  forecastDay?: number;
  /** A total spending limit for the month, set by hand (modes 'limit' and 'combined'). */
  monthlyLimit?: number;
  /** How spending is planned: one total limit (default), budgets by category (the limit is their sum),
   *  or both (category budgets are part of the total limit). */
  budgetMode?: BudgetMode;
  /** The limit and «free until income» strip on the Операции tab (on unless turned off). */
  planBarEnabled?: boolean;
  /** The «enter in one line» button on the Операции tab (on unless turned off). */
  lineInputEnabled?: boolean;
  /** The «receipt photo» button on the Операции tab (on unless turned off). */
  receiptInputEnabled?: boolean;
  /** Input from a home-screen widget: ask for the PIN first (only with the PIN on). */
  widgetAskPin?: boolean;
  /** After input from a widget stay in the app (Операции); otherwise the app closes. */
  widgetStay?: boolean;
  /** Android: draft operations from the notifications of the chosen bank apps. */
  bankInputEnabled?: boolean;
  bankApps?: BankApp[];
  /** Subscriptions the user confirmed (see src/utils/subscriptions.ts). */
  subscriptions?: Subscription[];
  /** Keys of regular expenses the user said are not subscriptions. */
  subscriptionsRejected?: string[];
  /** Remind the day before a subscription is charged. */
  subscriptionReminders?: boolean;
  /** Automatic backups on this device. */
  backup?: BackupSettings;
  /** After an update, show «Что нового» on the first launch (on unless turned off). */
  whatsNewEnabled?: boolean;
}

/** An app whose notifications become draft operations, and the account they are recorded on. */
export interface BankApp { pkg: string; label: string; accountId?: string }

export interface Subscription {
  /** What its charges have in common (see subscriptionKey). */
  key: string;
  name: string;
  period: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
}

export interface BackupSettings {
  enabled: boolean;
  frequency: 'daily' | 'weekly' | 'monthly';
  /** How many automatic copies to keep; older ones are deleted. */
  keep: number;
  /** Android: a folder the user picked (e.g. in Google Drive) where each copy is also saved. */
  folderUri?: string;
  folderName?: string;
  /** Android: copies also go to the user's Google Drive (a folder the app creates there). */
  drive?: { email: string; folderId?: string };
}

export interface ReminderSettings {
  enabled: boolean;
  hour: number;
  minute: number;
  /** Days of the week to remind on: 1 = Monday … 7 = Sunday. */
  days: number[];
}

// Navigation types
export type RootStackParamList = {
  Main: undefined;
  AddTransaction: {
    type?: TransactionType; accountId?: string;
    prefill?: { type?: TransactionType; amount?: number; categoryId?: string; accountId?: string; toAccountId?: string; date?: string; note?: string; person?: string; isCopy?: boolean; isRefund?: boolean; refundOf?: string;
      /** Made from a bank notification: this draft goes once the operation is saved. */
      bankDraft?: string;
      /** Opened from favourites or from the voice / one-line sheet (for the usage statistics). */
      from?: 'favorite' | 'voice' | 'line' };
  } | undefined;
  EditTransaction: { transactionId: string };
  /** copyFrom: an account whose settings fill the new one. */
  AddAccount: { copyFrom?: string } | undefined;
  EditAccount: { accountId: string };
  AccountTransactions: { accountId: string };
  Export: { from?: string; to?: string; accountId?: string } | undefined;
  StepAdd: { accountId?: string } | undefined;
  AddBudget: undefined;
  EditBudget: { budgetId: string };
  Budgets: undefined;
  Statistics: undefined;
  Categories: { editId?: string } | undefined;
  Import: undefined;
  AiSettings: undefined;
  Sync: undefined;
  InputMethods: undefined;
  Reminders: undefined;
  Security: undefined;
  Backup: undefined;
  Faq: undefined;
  TextScale: undefined;
  Updates: undefined;
  About: undefined;
  Licenses: undefined;
  SharedAccounts: { accountId?: string } | undefined;
  AskAI: undefined;
  Receipt: { accountId?: string } | undefined;
  PersonDebts: { person: string };
  WidgetSettings: undefined;
  Subscriptions: undefined;
  BankInput: undefined;
  BankDrafts: undefined;
  ConnectAI: undefined;
};

export type TabParamList = {
  Transactions: undefined;
  /** Desktop only: Бюджет / Лимит is a sidebar page there, and the Обзор dashboard. */
  Budgets: undefined;
  Overview: undefined;
  Reports: undefined;
  Assets: undefined;
  More: undefined;
};
