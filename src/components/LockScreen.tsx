import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, AppState, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useColors } from '../theme/ThemeContext';
import { useSettingsStore } from '../store/useSettingsStore';
import { PinPad } from './PinPad';
import {
  useLockState, checkPin, hasPin, authenticateWithBiometrics, biometricsAvailable, RELOCK_AFTER_MS,
} from '../utils/appLock';
import { tr } from '../i18n';

/** Locks the app when it opens, if the lock is on. Called once the settings are loaded. */
export async function lockOnStart() {
  if (Platform.OS === 'web') return;
  if (useSettingsStore.getState().settings.lockEnabled && (await hasPin())) {
    useLockState.getState().setLocked(true);
  }
}

/**
 * Covers the whole app while it is locked. The app locks on start and again when it comes
 * back after more than RELOCK_AFTER_MS in the background, so a quick switch to the camera
 * or another app does not ask for the PIN.
 */
export function LockScreen() {
  const colors = useColors();
  const locked = useLockState(s => s.locked);
  const setLocked = useLockState(s => s.setLocked);
  const lockEnabled = useSettingsStore(s => !!s.settings.lockEnabled);
  const bioEnabled = useSettingsStore(s => !!s.settings.biometricEnabled);
  const backgroundAt = useRef<number | null>(null);
  const bioOffered = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') backgroundAt.current = Date.now();
      else if (state === 'active' && backgroundAt.current !== null) {
        const away = Date.now() - backgroundAt.current;
        backgroundAt.current = null;
        if (away > RELOCK_AFTER_MS && useSettingsStore.getState().settings.lockEnabled) {
          hasPin().then(has => { if (has) setLocked(true); });
        }
      }
    });
    return () => sub.remove();
  }, []);

  const tryBiometric = async () => {
    if (!(await biometricsAvailable())) return;
    if (await authenticateWithBiometrics()) setLocked(false);
  };

  // Offer the fingerprint or face as soon as the lock screen shows.
  useEffect(() => {
    if (!locked) { bioOffered.current = false; return; }
    if (bioEnabled && !bioOffered.current) {
      bioOffered.current = true;
      tryBiometric();
    }
  }, [locked, bioEnabled]);

  if (!locked || !lockEnabled) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, zIndex: 1000, elevation: 1000 }]}>
      <SafeAreaView style={{ flex: 1, justifyContent: 'center' }}>
        <PinPad
          title={tr('Введите PIN-код')}
          onComplete={async pin => {
            const ok = await checkPin(pin);
            if (ok) setLocked(false);
            return ok;
          }}
          onBiometric={bioEnabled ? tryBiometric : undefined}
        />
      </SafeAreaView>
    </View>
  );
}
