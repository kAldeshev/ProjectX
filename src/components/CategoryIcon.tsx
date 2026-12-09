import React from 'react';
import { View, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors } from '../theme';

interface Props {
  icon: string;
  color: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZES = {
  sm: { container: 32, icon: 16 },
  md: { container: 42, icon: 22 },
  lg: { container: 52, icon: 28 },
};

export function CategoryIcon({ icon, color, size = 'md' }: Props) {
  const dim = SIZES[size];
  return (
    <View
      style={[
        styles.container,
        {
          width: dim.container,
          height: dim.container,
          borderRadius: Math.round(dim.container * 0.28),
          backgroundColor: `${color}22`,
        },
      ]}
    >
      <MaterialIcons name={icon as any} size={dim.icon} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
