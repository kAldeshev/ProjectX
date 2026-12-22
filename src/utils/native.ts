// The app's own small native module (modules/money-native). It exists in the Android build only;
// elsewhere everything here says «not available».
import { requireOptionalNativeModule } from 'expo';

export interface BankNotification { id: string; pkg: string; title: string; text: string; time: number }

interface MoneyNative {
  closeApp(): Promise<void>;
  isBankAccessGranted(): boolean;
  openBankAccessSettings(): Promise<void>;
  setBankApps(packages: string[]): void;
  readBankNotifications(): BankNotification[];
  removeBankNotifications(ids: string[]): void;
  listApps(): Promise<{ pkg: string; label: string }[]>;
}

const native = requireOptionalNativeModule<MoneyNative>('MoneyNative');

export const canCloseApp = !!native;
/** Closes the app for good: its window goes from the list of recent apps too. */
export const closeApp = () => { native?.closeApp().catch(() => {}); };

export const bankSupported = !!native;
export const bankNative = native;
