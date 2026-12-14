import React, { useEffect, useState } from 'react';
import { View, ScrollView, Modal } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSettingsStore } from '../store/useSettingsStore';
import { Group, Row, SettingsHeader } from '../components/SettingsList';
import { PinPad } from '../components/PinPad';
import { Alert } from '../components/AppAlert';
import { useColors } from '../theme/ThemeContext';
import { spacing } from '../theme';
import { haptic } from '../utils/haptics';
import { setPin, clearPin, checkPin, biometricsAvailable, authenticateWithBiometrics } from '../utils/appLock';
import { tr } from '../i18n';

// Setting a PIN asks for it twice; turning the lock off or changing the PIN asks for the old one.
type Step = null | 'new' | 'repeat' | 'verifyOff' | 'verifyChange';

const TITLES: Record<Exclude<Step, null>, { title: string; subtitle: string }> = {
  new: { title: 'Новый PIN-код', subtitle: 'Придумайте 4 цифры' },
  repeat: { title: 'Повторите PIN-код', subtitle: 'Введите те же 4 цифры' },
  verifyOff: { title: 'Текущий PIN-код', subtitle: 'Чтобы выключить защиту' },
  verifyChange: { title: 'Текущий PIN-код', subtitle: 'Чтобы сменить PIN' },
};

export function SecurityScreen() {
  const colors = useColors();
  const settings = useSettingsStore(s => s.settings);
  const update = useSettingsStore(s => s.update);
  const [step, setStep] = useState<Step>(null);
  const [firstPin, setFirstPin] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);

  useEffect(() => { biometricsAvailable().then(setBioAvailable); }, []);

  const onPin = async (pin: string): Promise<boolean> => {
    if (step === 'new') { setFirstPin(pin); setStep('repeat'); return true; }
    if (step === 'repeat') {
      if (pin !== firstPin) {
        Alert.alert(tr('PIN-коды не совпали'), tr('Придумайте PIN ещё раз.'));
        setFirstPin('');
        setStep('new');
        return true;
      }
      await setPin(pin);
      update({ lockEnabled: true });
      haptic.success();
      setStep(null);
      return true;
    }
    if (!(await checkPin(pin))) return false;
    if (step === 'verifyOff') {
      await clearPin();
      update({ lockEnabled: false, biometricEnabled: false });
      setStep(null);
    } else {
      setStep('new');
    }
    return true;
  };

  const toggleBio = async (on: boolean) => {
    if (on && !(await authenticateWithBiometrics())) return;
    update({ biometricEnabled: on });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
      <SettingsHeader title={tr('Защита')} colors={colors} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }}>
        <Group
          footer={tr('PIN-код спрашивается при запуске и после минуты в фоне. Он хранится только на этом телефоне. Если забудете PIN, войти можно только по отпечатку или лицу, если они включены.')
            + (settings.lockEnabled && !bioAvailable ? tr('\n\nЧтобы входить по отпечатку или лицу, сначала добавьте их в настройках телефона.') : '')}
          colors={colors}
        >
          <Row
            icon="lock" tint="#30D158" label={tr('PIN-код')} toggle={!!settings.lockEnabled}
            onToggle={on => setStep(on ? 'new' : 'verifyOff')} colors={colors} last={!settings.lockEnabled}
          />
          {settings.lockEnabled && (
            <Row icon="password" tint="#0A84FF" label={tr('Сменить PIN-код')} onPress={() => setStep('verifyChange')} colors={colors}
              last={!bioAvailable} />
          )}
          {settings.lockEnabled && bioAvailable && (
            <Row icon="fingerprint" tint="#FF9F0A" label={tr('Отпечаток или лицо')} toggle={!!settings.biometricEnabled} onToggle={toggleBio} colors={colors} last />
          )}
        </Group>
      </ScrollView>

      <Modal visible={step !== null} animationType="slide" onRequestClose={() => setStep(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <SettingsHeader title="" colors={colors} onBack={() => setStep(null)} />
          {step && (
            <View style={{ flex: 1, justifyContent: 'center', paddingBottom: spacing.xxl }}>
              <PinPad resetKey={step} title={tr(TITLES[step].title)} subtitle={tr(TITLES[step].subtitle)} onComplete={onPin} />
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
