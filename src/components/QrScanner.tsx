import React, { useEffect, useRef } from 'react';
import { Modal, View, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { tr } from '../i18n';
import { CameraView, useCameraPermissions } from 'expo-camera';

export interface QrScannerProps {
  visible: boolean;
  onScanned: (data: string) => void;
  onClose: () => void;
}

export function QrScanner({ visible, onScanned, onClose }: QrScannerProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);

  useEffect(() => {
    if (!visible) return;
    handled.current = false;
    if (permission && !permission.granted && permission.canAskAgain) requestPermission();
  }, [visible, permission?.granted]);

  const denied = permission && !permission.granted && !permission.canAskAgain;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        {permission?.granted && visible ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              if (handled.current) return;
              handled.current = true;
              onScanned(data);
            }}
          />
        ) : null}

        <SafeAreaView style={styles.overlay} edges={['top', 'bottom']}>
          <View style={styles.top}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tr('Закрыть')} onPress={onClose} style={styles.close} hitSlop={12}>
              <MaterialIcons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>
          <View style={styles.frame} />
          <Text style={styles.hint}>
            {denied
              ? tr('Нет доступа к камере. Разрешите его в настройках телефона.')
              : tr('Наведите камеру на QR-код в окне «Подключение телефона» на компьютере')}
          </Text>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingBottom: 48 },
  top: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'flex-end', padding: 16 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  frame: { width: 260, height: 260, borderRadius: 20, borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' },
  hint: { color: '#fff', fontSize: 15, textAlign: 'center', paddingHorizontal: 32, lineHeight: 22, textShadowColor: '#000', textShadowRadius: 6 },
});
