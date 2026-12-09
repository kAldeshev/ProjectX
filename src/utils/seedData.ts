import { useTransactionsStore } from '../store/useTransactionsStore';
import { useAccountsStore } from '../store/useAccountsStore';
import { format, subDays, subMonths } from 'date-fns';

interface SeedTx {
  type: 'expense' | 'income';
  amount: number;
  categoryId: string;
  daysAgo: number;
  note?: string;
}

const SEED_TRANSACTIONS: SeedTx[] = [
  // Last 4 months of data
  // December
  { type: 'income', amount: 350000, categoryId: 'salary', daysAgo: 1, note: 'Зарплата декабрь' },
  { type: 'expense', amount: 12000, categoryId: 'food', daysAgo: 1 },
  { type: 'expense', amount: 8500, categoryId: 'transport', daysAgo: 2 },
  { type: 'expense', amount: 25000, categoryId: 'shopping', daysAgo: 2 },
  { type: 'expense', amount: 4500, categoryId: 'food', daysAgo: 3 },
  { type: 'expense', amount: 15000, categoryId: 'home', daysAgo: 3, note: 'Коммунальные' },
  { type: 'expense', amount: 3200, categoryId: 'transport', daysAgo: 4 },
  { type: 'expense', amount: 7800, categoryId: 'entertainment', daysAgo: 5 },
  { type: 'expense', amount: 18000, categoryId: 'health', daysAgo: 6, note: 'Стоматолог' },
  // November
  { type: 'income', amount: 350000, categoryId: 'salary', daysAgo: 32, note: 'Зарплата ноябрь' },
  { type: 'expense', amount: 85000, categoryId: 'shopping', daysAgo: 32, note: 'Одежда' },
  { type: 'expense', amount: 22000, categoryId: 'food', daysAgo: 33 },
  { type: 'expense', amount: 9500, categoryId: 'transport', daysAgo: 34 },
  { type: 'expense', amount: 15000, categoryId: 'home', daysAgo: 35 },
  { type: 'expense', amount: 12000, categoryId: 'entertainment', daysAgo: 36, note: 'Концерт' },
  { type: 'expense', amount: 6500, categoryId: 'food', daysAgo: 37 },
  { type: 'income', amount: 45000, categoryId: 'other_income', daysAgo: 38, note: 'Фриланс' },
  { type: 'expense', amount: 3800, categoryId: 'transport', daysAgo: 39 },
  { type: 'expense', amount: 28000, categoryId: 'health', daysAgo: 40 },
  { type: 'expense', amount: 11000, categoryId: 'food', daysAgo: 42 },
  { type: 'expense', amount: 7200, categoryId: 'personal', daysAgo: 44, note: 'Парикмахер' },
  { type: 'expense', amount: 5000, categoryId: 'education', daysAgo: 46 },
  { type: 'expense', amount: 14500, categoryId: 'food', daysAgo: 48 },
  { type: 'expense', amount: 4200, categoryId: 'transport', daysAgo: 50 },
  { type: 'expense', amount: 55000, categoryId: 'home', daysAgo: 55, note: 'Ремонт' },
  // October
  { type: 'income', amount: 350000, categoryId: 'salary', daysAgo: 63, note: 'Зарплата октябрь' },
  { type: 'income', amount: 30000, categoryId: 'other_income', daysAgo: 65, note: 'Премия' },
  { type: 'expense', amount: 18000, categoryId: 'food', daysAgo: 63 },
  { type: 'expense', amount: 7500, categoryId: 'transport', daysAgo: 64 },
  { type: 'expense', amount: 42000, categoryId: 'shopping', daysAgo: 65 },
  { type: 'expense', amount: 15000, categoryId: 'home', daysAgo: 66 },
  { type: 'expense', amount: 9800, categoryId: 'entertainment', daysAgo: 68 },
  { type: 'expense', amount: 6200, categoryId: 'food', daysAgo: 70 },
  { type: 'expense', amount: 3500, categoryId: 'transport', daysAgo: 72 },
  { type: 'expense', amount: 22000, categoryId: 'health', daysAgo: 74 },
  { type: 'expense', amount: 8900, categoryId: 'food', daysAgo: 76 },
  { type: 'expense', amount: 12000, categoryId: 'sports', daysAgo: 78, note: 'Абонемент зал' },
  { type: 'expense', amount: 15000, categoryId: 'home', daysAgo: 80 },
  { type: 'expense', amount: 4800, categoryId: 'personal', daysAgo: 82 },
  { type: 'expense', amount: 7100, categoryId: 'food', daysAgo: 84 },
  { type: 'expense', amount: 5500, categoryId: 'transport', daysAgo: 86 },
  // September
  { type: 'income', amount: 320000, categoryId: 'salary', daysAgo: 94, note: 'Зарплата сентябрь' },
  { type: 'expense', amount: 16000, categoryId: 'food', daysAgo: 94 },
  { type: 'expense', amount: 8800, categoryId: 'transport', daysAgo: 95 },
  { type: 'expense', amount: 65000, categoryId: 'travel', daysAgo: 97, note: 'Алматы' },
  { type: 'expense', amount: 14000, categoryId: 'home', daysAgo: 100 },
  { type: 'expense', amount: 7500, categoryId: 'entertainment', daysAgo: 102 },
  { type: 'expense', amount: 11000, categoryId: 'food', daysAgo: 104 },
  { type: 'expense', amount: 4300, categoryId: 'transport', daysAgo: 106 },
  { type: 'expense', amount: 19000, categoryId: 'shopping', daysAgo: 108 },
  { type: 'expense', amount: 8500, categoryId: 'health', daysAgo: 110 },
  { type: 'expense', amount: 6000, categoryId: 'food', daysAgo: 112 },
  { type: 'expense', amount: 3900, categoryId: 'personal', daysAgo: 115 },
  { type: 'expense', amount: 12500, categoryId: 'gifts', daysAgo: 118, note: 'Подарок' },
];

export async function resetAndReseed(): Promise<number> {
  const { clearAll } = useTransactionsStore.getState();
  clearAll();
  await new Promise(r => setTimeout(r, 100));
  return seedTestData(true);
}

export async function seedTestData(force = false): Promise<number> {
  const { accounts } = useAccountsStore.getState();
  const { add, transactions } = useTransactionsStore.getState();

  if (accounts.length === 0) return 0;

  // Guard: prevent re-seeding
  if (!force && transactions.some(t => t.note === 'Зарплата декабрь')) return -1;

  const cashAccount = accounts.find(a =>
    a.name.toLowerCase().includes('наличн') || a.type === 'cash'
  ) ?? accounts[0];

  const bankAccount = accounts.find(a =>
    a.type === 'card' || a.name.toLowerCase().includes('банк') ||
    a.name.toLowerCase().includes('bank')
  ) ?? accounts[0];

  const today = new Date();
  let count = 0;

  for (const tx of SEED_TRANSACTIONS) {
    const txDate = subDays(today, tx.daysAgo);
    const account = tx.type === 'income' || tx.daysAgo % 3 === 0 ? bankAccount : cashAccount;

    add({
      type: tx.type,
      amount: tx.amount,
      categoryId: tx.categoryId,
      accountId: account.id,
      date: format(txDate, 'yyyy-MM-dd'),
      note: tx.note ?? '',
    });
    count++;
  }

  return count;
}
