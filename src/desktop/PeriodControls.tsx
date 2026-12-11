import React, { useState } from 'react';
import { MaterialIcons } from '@expo/vector-icons';
import { useColors } from '../theme/ThemeContext';
import { formatMonthYear } from '../utils/dateUtils';
import { MonthYearPicker } from '../components/MonthYearPicker';
import { tr } from '../i18n';
import { useDesktopStore } from './desktopStore';

/** ‹ Декабрь 2026 › with Месяц / Год: one period shared by the desktop pages (← and → move it). */
export function PeriodControls({ yearOnly }: { yearOnly?: boolean }) {
  const colors = useColors();
  const { periodKind, anchor, setPeriodKind, setAnchor, shiftPeriod } = useDesktopStore();
  const [picker, setPicker] = useState(false);
  const kind = yearOnly ? 'year' : periodKind;
  const shift = (dir: 1 | -1) => (yearOnly ? setAnchor(new Date(anchor.getFullYear() + dir, anchor.getMonth(), 1)) : shiftPeriod(dir));
  return (
    <>
      <div className="mmd-period">
        <button className="mmd-icon-btn" onClick={() => shift(-1)} title={tr('Назад') + ' (←)'}><MaterialIcons name="chevron-left" size={22} color={colors.textSecondary} /></button>
        <button className="mmd-period-label" onClick={() => setPicker(true)}>
          {kind === 'year' ? String(anchor.getFullYear()) : formatMonthYear(anchor)}
        </button>
        <button className="mmd-icon-btn" onClick={() => shift(1)} title={tr('Вперёд') + ' (→)'}><MaterialIcons name="chevron-right" size={22} color={colors.textSecondary} /></button>
      </div>
      {!yearOnly && (
        <div className="mmd-seg">
          <button className={periodKind === 'month' ? 'on' : ''} onClick={() => setPeriodKind('month')}>{tr('Месяц')}</button>
          <button className={periodKind === 'year' ? 'on' : ''} onClick={() => setPeriodKind('year')}>{tr('Год')}</button>
        </div>
      )}
      <MonthYearPicker
        visible={picker}
        value={anchor}
        yearOnly={kind === 'year'}
        onSelect={d => { setAnchor(d); setPicker(false); }}
        onClose={() => setPicker(false)}
      />
    </>
  );
}

/** ← and → move the period while a page is on screen and no field has the focus. */
export function usePeriodKeys(active: boolean) {
  const shiftPeriod = useDesktopStore(s => s.shiftPeriod);
  React.useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); shiftPeriod(e.key === 'ArrowLeft' ? -1 : 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}
