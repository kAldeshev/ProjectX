// One-time changes to data made by older versions, run after the stores are loaded.
import { useBudgetsStore } from '../store/useBudgetsStore';
import { useCategoriesStore } from '../store/useCategoriesStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { getCategoryById } from '../data/categories';
import { budgetLimit } from './budgetPlan';

/**
 * Older versions kept a mandatory payment on a budget; it is now a mark on the category, so it
 * works in every budget mode. The budget itself stays. The budget mode is chosen once from what
 * the user already has: budgets (other than old mandatory ones) and a total limit → combined,
 * only budgets → budget, otherwise the total limit.
 */
export function migrateBudgets() {
  const budgetsStore = useBudgetsStore.getState();
  const categories = useCategoriesStore.getState();
  const settingsStore = useSettingsStore.getState();
  const budgets = budgetsStore.budgets;

  if (!settingsStore.settings.budgetMode) {
    const hasBudgets = budgets.some(b => !b.mandatory);
    const hasLimit = (settingsStore.settings.monthlyLimit ?? 0) > 0;
    settingsStore.update({ budgetMode: hasBudgets ? (hasLimit ? 'combined' : 'budget') : 'limit' });
  }

  for (const b of budgets) {
    if (!b.mandatory) continue;
    const cat = getCategoryById(b.categoryId);
    if (cat && cat.type === 'expense' && !cat.mandatory) {
      const amount = budgetLimit(b, new Date()) || b.limit;
      categories.update(b.categoryId, {
        mandatory: true,
        mandatoryAmount: amount > 0 ? amount : undefined,
        mandatoryDay: b.dueDay ?? 31,
      });
    }
    budgetsStore.update(b.id, { mandatory: undefined, dueDay: undefined });
  }
}
