import { Platform } from 'react-native';
import { create } from 'zustand';
import { useIsWide } from '../theme/layout';

/**
 * The desktop layout: the app runs in the browser engine (the Windows app or a browser) on a wide
 * window. It gets a sidebar, a table of operations and keyboard shortcuts instead of the phone tabs.
 * Narrowed below the breakpoint the window shows the phone layout again.
 */
export const useIsDesktop = () => {
  const wide = useIsWide();
  return Platform.OS === 'web' && wide;
};

export type PeriodKind = 'month' | 'year';
export type TypeFilter = 'all' | 'expense' | 'income' | 'transfer';

interface DesktopState {
  /** The period the desktop pages show: a month or a year around this date. */
  periodKind: PeriodKind;
  anchor: Date;
  /** Only the operations of this account (picked in the sidebar or the filter row). */
  accountId: string | null;
  setPeriodKind: (kind: PeriodKind) => void;
  setAnchor: (d: Date) => void;
  shiftPeriod: (dir: 1 | -1) => void;
  setAccountId: (id: string | null) => void;
  /** The filter row of the operations table; analytics sets them to open a category's operations. */
  typeFilter: TypeFilter;
  catFilter: string;
  setTypeFilter: (t: TypeFilter) => void;
  setCatFilter: (id: string) => void;
}

export const useDesktopStore = create<DesktopState>((set, get) => ({
  periodKind: 'month',
  anchor: new Date(),
  accountId: null,
  setPeriodKind: periodKind => set({ periodKind }),
  setAnchor: anchor => set({ anchor }),
  shiftPeriod: dir => {
    const { anchor, periodKind } = get();
    set({
      anchor: periodKind === 'year'
        ? new Date(anchor.getFullYear() + dir, anchor.getMonth(), 1)
        : new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1),
    });
  },
  setAccountId: accountId => set({ accountId }),
  typeFilter: 'all',
  catFilter: '',
  setTypeFilter: typeFilter => set({ typeFilter }),
  setCatFilter: catFilter => set({ catFilter }),
}));

/** Whether a date (an operation's ISO date) falls into the chosen period. */
export function inPeriod(d: Date, kind: PeriodKind, anchor: Date): boolean {
  if (d.getFullYear() !== anchor.getFullYear()) return false;
  return kind === 'year' || d.getMonth() === anchor.getMonth();
}
