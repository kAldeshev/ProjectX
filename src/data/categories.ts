import { Category } from '../types';
import { tr } from '../i18n';
import { EN } from '../i18n/en';

export const DEFAULT_EXPENSE_CATEGORIES: Category[] = [
  { id: 'food', name: 'Еда', type: 'expense', icon: 'restaurant', color: '#DA7E7E' },
  { id: 'transport', name: 'Транспорт', type: 'expense', icon: 'directions-car', color: '#D69573' },
  { id: 'shopping', name: 'Покупки', type: 'expense', icon: 'shopping-bag', color: '#CBB24D' },
  { id: 'entertainment', name: 'Развлечения', type: 'expense', icon: 'movie', color: '#8BB859' },
  { id: 'health', name: 'Здоровье', type: 'expense', icon: 'local-hospital', color: '#D16177' },
  { id: 'home', name: 'Дом', type: 'expense', icon: 'home', color: '#39B5C5' },
  { id: 'education', name: 'Образование', type: 'expense', icon: 'school', color: '#5C98C8' },
  { id: 'utilities', name: 'Коммунальные', type: 'expense', icon: 'bolt', color: '#8980D3' },
  { id: 'travel', name: 'Путешествия', type: 'expense', icon: 'flight', color: '#C15B7E' },
  { id: 'personal', name: 'Личное', type: 'expense', icon: 'person', color: '#9F53AC' },
  { id: 'subscriptions', name: 'Подписки', type: 'expense', icon: 'subscriptions', color: '#D0785C' },
  { id: 'insurance', name: 'Страховка', type: 'expense', icon: 'security', color: '#8A7168' },
  { id: 'gifts', name: 'Подарки', type: 'expense', icon: 'card-giftcard', color: '#CB6D66' },
  { id: 'sports', name: 'Спорт', type: 'expense', icon: 'fitness-center', color: '#71A473' },
  { id: 'beauty', name: 'Красота', type: 'expense', icon: 'face', color: '#C15B7E' },
  { id: 'pets', name: 'Животные', type: 'expense', icon: 'pets', color: '#8A7168' },
  { id: 'other_expense', name: 'Прочее', type: 'expense', icon: 'more-horiz', color: '#95959F' },
];

export const DEFAULT_INCOME_CATEGORIES: Category[] = [
  { id: 'salary', name: 'Зарплата', type: 'income', icon: 'work', color: '#65B078' },
  { id: 'freelance', name: 'Фриланс', type: 'income', icon: 'computer', color: '#75BC84' },
  { id: 'investment', name: 'Инвестиции', type: 'income', icon: 'trending-up', color: '#39B5C5' },
  { id: 'gift_income', name: 'Подарок', type: 'income', icon: 'card-giftcard', color: '#CB964C' },
  { id: 'business', name: 'Бизнес', type: 'income', icon: 'business', color: '#5C98C8' },
  { id: 'rental', name: 'Аренда', type: 'income', icon: 'house', color: '#8980D3' },
  { id: 'bonus', name: 'Бонус', type: 'income', icon: 'star', color: '#CBB24D' },
  { id: 'refund', name: 'Возврат', type: 'income', icon: 'undo', color: '#DA7E7E' },
  { id: 'other_income', name: 'Прочее', type: 'income', icon: 'more-horiz', color: '#95959F' },
];

export const BALANCE_ADJ_EXPENSE: Category = {
  id: 'balance_adj_expense', name: 'Корректировка остатка',
  type: 'expense', icon: 'swap-vert', color: '#95959F',
};
export const BALANCE_ADJ_INCOME: Category = {
  id: 'balance_adj_income', name: 'Корректировка остатка',
  type: 'income', icon: 'swap-vert', color: '#95959F',
};

export const ALL_CATEGORIES = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];

/** The category of a correction kept out of income and expenses (type 'adjustment'). */
export const BALANCE_ADJ: Category = {
  id: 'balance_adj', name: 'Корректировка остатка',
  type: 'expense', icon: 'tune', color: '#95959F',
};

const SPECIAL_CATEGORIES: Category[] = [BALANCE_ADJ_EXPENSE, BALANCE_ADJ_INCOME, BALANCE_ADJ];

// Built-in categories can be renamed, restyled or deleted. The change is stored in the categories
// store as a record with the same id (deleted ones get `hidden`), so it syncs like any other category.
function storedCategories(): Category[] {
  try {
    const { useCategoriesStore } = require('../store/useCategoriesStore');
    return useCategoriesStore.getState().customCategories;
  } catch { return []; }
}

export const isBuiltinCategory = (id: string) => ALL_CATEGORIES.some(c => c.id === id);

/** A built-in category with the user's changes applied (hidden ones included). */
export const getBuiltinCategory = (id: string, stored = storedCategories()): Category | undefined => {
  const base = ALL_CATEGORIES.find(c => c.id === id);
  if (!base) return undefined;
  const own = stored.find(c => c.id === id);
  // A built-in name the user has not changed is shown in the interface language.
  const renamed = own?.name && own.name !== base.name && own.name !== EN[base.name];
  const name = renamed ? own!.name : tr(base.name);
  return own ? { ...base, ...own, type: base.type, name } : { ...base, name };
};

/** Built-in categories of one type as the user sees them, deleted ones left out. */
export const getBuiltinCategories = (type: 'expense' | 'income', stored = storedCategories()): Category[] =>
  (type === 'expense' ? DEFAULT_EXPENSE_CATEGORIES : DEFAULT_INCOME_CATEGORIES)
    .map(c => getBuiltinCategory(c.id, stored)!)
    .filter(c => !c.hidden);

/** The user's own categories (not changes to built-in ones). */
export const getUserCategories = (stored = storedCategories()): Category[] =>
  stored.filter(c => !isBuiltinCategory(c.id) && !c.hidden);

export const getCategoryById = (id: string): Category | undefined => {
  const special = SPECIAL_CATEGORIES.find(c => c.id === id);
  if (special) return { ...special, name: tr(special.name) };
  const stored = storedCategories();
  return getBuiltinCategory(id, stored) ?? stored.find(c => c.id === id);
};

const visibleOfType = (type: 'expense' | 'income'): Category[] => {
  const stored = storedCategories();
  const shown = new Set(getBuiltinCategories(type, stored).map(c => c.id));
  // Subcategories of a deleted built-in category go with it.
  const own = getUserCategories(stored).filter(c => c.type === type && (!c.parentId || shown.has(c.parentId) || !isBuiltinCategory(c.parentId)));
  return [...getBuiltinCategories(type, stored), ...own];
};

export const getExpenseCategories = (): Category[] => visibleOfType('expense');
/** A budget on an income category is a plan of what should come in, not a spending limit. */
export const isIncomeCategory = (id: string): boolean => getCategoryById(id)?.type === 'income';

/** The top category a category belongs to: its parent, or itself when it has none. */
export const topCategoryId = (id: string): string => getCategoryById(id)?.parentId ?? id;

/** Whether an operation is in the category or one of its subcategories. */
export const inCategory = (t: { categoryId: string }, categoryId: string): boolean =>
  t.categoryId === categoryId || getCategoryById(t.categoryId)?.parentId === categoryId;
export const getIncomeCategories = (): Category[] => visibleOfType('income');

/**
 * The category palette used to be bright; it was softened so the icons are calmer.
 * Categories saved before that (edited built-ins, custom ones, data from sync) still
 * carry the old colours, so they are mapped to their softened counterparts on load.
 */
const SOFTENED_COLORS: Record<string, string> = {
  '#00BCD4': '#39B5C5',
  '#2196F3': '#5C98C8',
  '#30D5C8': '#64B7B0',
  '#32D74B': '#65B872',
  '#34C759': '#65B078',
  '#4CAF50': '#71A473',
  '#52D86E': '#75BC84',
  '#795548': '#8A7168',
  '#7B6CF6': '#8980D3',
  '#7ED321': '#8BB859',
  '#8E8EA0': '#95959F',
  '#9C27B0': '#9F53AC',
  '#E91E63': '#C15B7E',
  '#F44336': '#CB6D66',
  '#FF2D55': '#D16177',
  '#FF375F': '#D3667C',
  '#FF5722': '#D0785C',
  '#FF6B6B': '#DA7E7E',
  '#FF8E53': '#D69573',
  '#FF9500': '#CB964C',
  '#FFCC02': '#CBB24D',
};

export function softenCategoryColor(color: string): string {
  return SOFTENED_COLORS[color?.toUpperCase?.()] ?? color;
}

/** A colour the user picked, moved one step off an old palette colour so loading does not soften it. */
export function keepPickedColor(color: string): string {
  const c = color.toUpperCase();
  if (!SOFTENED_COLORS[c]) return color;
  const last = parseInt(c.slice(-1), 16);
  return c.slice(0, -1) + (last === 15 ? 'E' : (last + 1).toString(16).toUpperCase());
}
