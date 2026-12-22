// «Стандартный ИИ»: the user signs in to their own free OpenRouter account in the browser and the app
// gets a key for it (OAuth with PKCE, https://openrouter.ai/docs → OAuth PKCE). No key of ours is in
// the app, and nobody types a key by hand.
//
// Trial version: without a callback address OpenRouter shows a one-time code (valid for 10 minutes)
// that the user pastes into the app. Returning by itself would need an https page of ours.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { Linking } from 'react-native';
import { useSettingsStore } from '../store/useSettingsStore';
import { tr } from '../i18n';

const PENDING_KEY = '@openrouter_login_v1';
/** OpenRouter's code lives 10 minutes; the sign-in itself may take a while before it. */
const PENDING_MS = 60 * 60_000;

const base64url = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** 64 random characters; 256 is a multiple of 64, so each is equally likely. */
const randomText = async () => Array.from(await Crypto.getRandomBytesAsync(64), b => B64[b & 63]).join('');

/** Opens the OpenRouter sign-in page. The secret that proves the code is ours stays on this device. */
export async function startOpenRouterLogin(): Promise<void> {
  const verifier = await randomText();
  const challenge = base64url(await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 },
  ));
  // Kept in storage: the system may close the app while the browser is open.
  await AsyncStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, at: Date.now() }));
  await Linking.openURL(`https://openrouter.ai/auth?code_challenge=${challenge}&code_challenge_method=S256`);
}

/** Whether a sign-in was started and waits for its code. */
export async function openRouterLoginPending(): Promise<boolean> {
  return !!(await readPending());
}

async function readPending(): Promise<string | null> {
  try {
    const p = JSON.parse((await AsyncStorage.getItem(PENDING_KEY)) ?? 'null');
    return p?.verifier && Date.now() - p.at < PENDING_MS ? p.verifier : null;
  } catch {
    return null;
  }
}

/** The pasted code, also out of a copied address («…?code=…»). */
export const cleanCode = (text: string) => (/[?&]code=([^&#\s]+)/.exec(text)?.[1] ?? text).trim();

/** Exchanges the pasted code for a key and turns «Стандартный ИИ» on. */
export async function finishOpenRouterLogin(pasted: string): Promise<void> {
  const code = cleanCode(pasted);
  if (!code || /\s/.test(code)) throw new Error(tr('Скопируйте код со страницы OpenRouter целиком.'));
  const verifier = await readPending();
  if (!verifier) throw new Error(tr('Вход начат слишком давно. Нажмите «Подключить» ещё раз.'));
  let res: Response;
  try {
    res = await fetch('https://openrouter.ai/api/v1/auth/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
    });
  } catch {
    throw new Error(tr('Нет связи. Проверьте интернет.'));
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || typeof body?.key !== 'string') {
    throw new Error(res.status === 400 || res.status === 403
      ? tr('Код не подошёл или устарел (он действует 10 минут). Нажмите «Подключить» ещё раз.')
      : tr('OpenRouter ответил ошибкой {status}', { status: res.status }));
  }
  await AsyncStorage.removeItem(PENDING_KEY);
  useSettingsStore.getState().update({ aiMode: 'standard', aiStandardKey: body.key });
}

/** Forgets the key on this device. */
export function disconnectOpenRouter() {
  useSettingsStore.getState().update({ aiMode: 'off', aiStandardKey: undefined });
}
