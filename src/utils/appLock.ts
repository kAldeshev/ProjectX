import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import { tr } from '../i18n';

/**
 * The app lock: a PIN, optionally replaced by fingerprint or face. The PIN is stored on
 * this device only, salted and hashed, and is never synced to the computer.
 */

const PIN_KEY = '@app_pin_v1';
const TRIES_KEY = '@app_pin_tries_v1';
/** Wrong PINs in a row before a pause, and the pauses that follow (the last one repeats). */
const FREE_TRIES = 5;
const PAUSES_MS = [30_000, 60_000, 5 * 60_000, 15 * 60_000];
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
  const salt = Array.from(Crypto.getRandomBytes(8), b => b.toString(16).padStart(2, '0')).join('');
  await AsyncStorage.setItem(PIN_KEY, JSON.stringify({ salt, hash: hash(pin, salt) }));
}

export async function clearPin(): Promise<void> {
  await AsyncStorage.multiRemove([PIN_KEY, TRIES_KEY]);
}

async function readTries(): Promise<{ n: number; at: number; until: number }> {
  try {
    return JSON.parse((await AsyncStorage.getItem(TRIES_KEY)) ?? '') as { n: number; at: number; until: number };
  } catch {
    return { n: 0, at: 0, until: 0 };
  }
}

/** How long to wait before the next PIN after too many wrong ones, in ms (0: no wait). */
export async function pinWaitMs(): Promise<number> {
  const t = await readTries();
  // The clock was set back: count the pause from now rather than wait for the old time.
  return Math.min(Math.max(0, t.until - Date.now()), PAUSES_MS[PAUSES_MS.length - 1]);
}

export async function checkPin(pin: string): Promise<boolean> {
  const raw = await AsyncStorage.getItem(PIN_KEY);
  if (!raw) return false;
  if (await pinWaitMs()) return false;
  const { salt, hash: stored } = JSON.parse(raw);
  if (hash(pin, salt) === stored) {
    await AsyncStorage.removeItem(TRIES_KEY);
    return true;
  }
  const n = (await readTries()).n + 1;
  const pause = n < FREE_TRIES ? 0 : PAUSES_MS[Math.min(n - FREE_TRIES, PAUSES_MS.length - 1)];
  await AsyncStorage.setItem(TRIES_KEY, JSON.stringify({ n, at: Date.now(), until: pause ? Date.now() + pause : 0 }));
  return false;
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
      promptMessage: tr('Вход в MoneyDaily'),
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
