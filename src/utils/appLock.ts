import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import { create } from 'zustand';
import { tr } from '../i18n';

/**
 * The app lock: a PIN, optionally replaced by fingerprint or face. The PIN is stored on
 * this device only, salted and hashed, and is never synced to the computer.
 */

const PIN_KEY = '@app_pin_v1';
export const PIN_LENGTH = 4;
/** After this long in the background the app asks for the PIN again. */
export const RELOCK_AFTER_MS = 60_000;

// FNV-1a over salt + PIN, repeated. A 4-digit PIN cannot be made strong by hashing; this
// only keeps the digits from lying in storage as plain text.
function hash(pin: string, salt: string): string {
  let h = 0x811c9dc5;
  const s = `${salt}:${pin}`;
  for (let round = 0; round < 500; round++) {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= round;
  }
  return h.toString(16);
}

export async function hasPin(): Promise<boolean> {
  return !!(await AsyncStorage.getItem(PIN_KEY));
}

export async function setPin(pin: string): Promise<void> {
  const salt = Math.random().toString(36).slice(2, 10);
  await AsyncStorage.setItem(PIN_KEY, JSON.stringify({ salt, hash: hash(pin, salt) }));
}

export async function clearPin(): Promise<void> {
  await AsyncStorage.removeItem(PIN_KEY);
}

export async function checkPin(pin: string): Promise<boolean> {
  const raw = await AsyncStorage.getItem(PIN_KEY);
  if (!raw) return false;
  const { salt, hash: stored } = JSON.parse(raw);
  return hash(pin, salt) === stored;
}

/** Whether the phone has a fingerprint or face enrolled that can unlock the app. */
export async function biometricsAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  } catch {
    return false;
  }
}

export async function authenticateWithBiometrics(): Promise<boolean> {
  try {
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage: tr('Вход в MoneyControl'),
      cancelLabel: tr('Ввести PIN'),
      disableDeviceFallback: true,
    });
    return res.success;
  } catch {
    return false;
  }
}

/** Whether the lock screen is up right now. */
export const useLockState = create<{ locked: boolean; setLocked: (v: boolean) => void }>(set => ({
  locked: false,
  setLocked: locked => set({ locked }),
}));
