import React from 'react';
import { View, TouchableOpacity, StyleSheet, Vibration } from 'react-native';
import { Text } from './AppText';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, fontSize, spacing, radius } from '../theme';

const KEYS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', '⌫'],
];

interface Props {
  value: string;
  onChange: (value: string) => void;
  maxDecimals?: number;
}

export function Numpad({ value, onChange, maxDecimals = 2 }: Props) {
  const handlePress = (key: string) => {
    Vibration.vibrate(10);

    if (key === '⌫') {
      onChange(value.length > 1 ? value.slice(0, -1) : '0');
      return;
    }

    if (key === '.') {
      if (value.includes('.')) return;
      onChange(value + '.');
      return;
    }

    // Digit
    if (value.includes('.')) {
      const parts = value.split('.');
      if (parts[1].length >= maxDecimals) return;
    }

    if (value === '0') {
      onChange(key);
    } else {
      if (value.replace('.', '').length >= 10) return;
      onChange(value + key);
    }
  };

  return (
    <View style={styles.container}>
      {KEYS.map((row, ri) => (
        <View key={ri} style={styles.row}>
          {row.map(key => (
            <TouchableOpacity
              key={key}
              style={[styles.key, key === '⌫' && styles.keyDelete]}
              onPress={() => handlePress(key)}
              activeOpacity={0.6}
            >
              {key === '⌫' ? (
                <MaterialIcons name="backspace" size={22} color={colors.textSecondary} />
              ) : (
                <Text style={styles.keyText}>{key}</Text>
              )}
            </TouchableOpacity>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%' },
  row: {
    flexDirection: 'row',
    marginBottom: 2,
  },
  key: {
    flex: 1,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 2,
    borderRadius: radius.md,
    backgroundColor: colors.card,
  },
  keyDelete: {
    backgroundColor: colors.surface,
  },
  keyText: {
    fontSize: fontSize.xl,
    fontWeight: '500',
    color: colors.text,
  },
});
