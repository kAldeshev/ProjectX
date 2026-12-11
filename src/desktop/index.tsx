// The desktop layout exists only in the web build (index.web.tsx). On the phone these are never
// rendered: useIsDesktop() is false there.
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

export { useIsDesktop, useDesktopStore } from './desktopStore';

export function DesktopSidebar(_: BottomTabBarProps) {
  return null;
}

export function DesktopTransactions() {
  return null;
}

export function DesktopReports() {
  return null;
}

export function DesktopOverview() {
  return null;
}
