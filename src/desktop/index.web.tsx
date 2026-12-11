// The desktop layout (web build). The phone build gets index.tsx, where these render nothing.
import React, { useEffect } from 'react';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useTransactionsStore } from '../store/useTransactionsStore';
import { DesktopSidebarView } from './DesktopSidebar';
import { DesktopTransactionsView } from './DesktopTransactions';
import { DesktopReportsView } from './DesktopReports';
import { DesktopOverviewView } from './DesktopOverview';
import { useDesktopStore } from './desktopStore';
import { navigationRef } from '../components/Tour';

export { useIsDesktop, useDesktopStore } from './desktopStore';

const isField = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

/** The sidebar, and the shortcuts that work on every desktop page: Ctrl+N, Ctrl+Z and Backspace. */
export function DesktopSidebar(props: BottomTabBarProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Backspace: back to the previous screen or section, anywhere but in a text field.
      if (e.code === 'Backspace' && !e.ctrlKey && !e.metaKey && !e.altKey && !isField(e.target) && !e.defaultPrevented) {
        if (navigationRef.isReady() && navigationRef.canGoBack()) {
          e.preventDefault();
          navigationRef.goBack();
        }
        return;
      }
      // Only while the main pages are on screen, not under a form opened over them.
      const root = navigationRef.isReady() ? navigationRef.getRootState() : undefined;
      if (root?.routes[root.index]?.name !== 'Main' || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.code;
      if (key === 'KeyN') {
        e.preventDefault();
        const accountId = useDesktopStore.getState().accountId;
        navigationRef.navigate('AddTransaction', accountId ? { accountId } : undefined);
      } else if (key === 'KeyZ' && !e.shiftKey && !isField(e.target)) {
        e.preventDefault();
        useTransactionsStore.getState().undoLast();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return <DesktopSidebarView {...props} />;
}

export function DesktopTransactions() {
  return <DesktopTransactionsView />;
}

export function DesktopReports() {
  return <DesktopReportsView />;
}

export function DesktopOverview() {
  return <DesktopOverviewView />;
}
