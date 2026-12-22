// The app's own small native module (modules/money-native). It exists in the Android build only;
// elsewhere everything here says «not available».
import { requireOptionalNativeModule } from 'expo';

export interface BankNotification { id: string; pkg: string; title: string; text: string; time: number }

interface MoneyNative {
  minimizeApp(): Promise<void>;
  isBankAccessGranted(): boolean;
  openBankAccessSettings(): Promise<void>;
  setBankApps(packages: string[]): void;
  readBankNotifications(): BankNotification[];
  removeBankNotifications(ids: string[]): void;
  listApps(): Promise<{ pkg: string; label: string }[]>;
}

const native = requireOptionalNativeModule<MoneyNative>('MoneyNative');

export const canMinimize = !!native;
/** Sends the app to the background, back to where the user came from. */
export const minimizeApp = () => { native?.minimizeApp().catch(() => {}); };

export const bankSupported = !!native;
export const bankNative = native;
