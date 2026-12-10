import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from './AppText';
import Svg, { Path, Circle } from 'react-native-svg';
import { colors, fontSize } from '../theme';

interface Slice {
  value: number;
  color: string;
  label: string;
}

interface Props {
  data: Slice[];
  size?: number;
  strokeWidth?: number;
  centerLabel?: string;
  centerSubLabel?: string;
}

function polarToCartesian(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function segmentPath(
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  startDeg: number,
  endDeg: number,
): string {
  const delta = endDeg - startDeg;
  if (delta >= 359.99) {
    // Full circle: draw two halves
    const a1 = polarToCartesian(cx, cy, outer, startDeg);
    const a2 = polarToCartesian(cx, cy, outer, startDeg + 180);
    const b1 = polarToCartesian(cx, cy, inner, startDeg);
    const b2 = polarToCartesian(cx, cy, inner, startDeg + 180);
    return [
      `M ${a1.x} ${a1.y}`,
      `A ${outer} ${outer} 0 1 1 ${a2.x} ${a2.y}`,
      `A ${outer} ${outer} 0 1 1 ${a1.x} ${a1.y}`,
      `M ${b1.x} ${b1.y}`,
      `A ${inner} ${inner} 0 1 0 ${b2.x} ${b2.y}`,
      `A ${inner} ${inner} 0 1 0 ${b1.x} ${b1.y}`,
      'Z',
    ].join(' ');
  }

  const large = delta > 180 ? 1 : 0;
  const a1 = polarToCartesian(cx, cy, outer, startDeg);
  const a2 = polarToCartesian(cx, cy, outer, endDeg);
  const b1 = polarToCartesian(cx, cy, inner, endDeg);
  const b2 = polarToCartesian(cx, cy, inner, startDeg);
  return [
    `M ${a1.x} ${a1.y}`,
    `A ${outer} ${outer} 0 ${large} 1 ${a2.x} ${a2.y}`,
    `L ${b1.x} ${b1.y}`,
    `A ${inner} ${inner} 0 ${large} 0 ${b2.x} ${b2.y}`,
    'Z',
  ].join(' ');
}

export function DonutChart({
  data,
  size = 200,
  strokeWidth = 36,
  centerLabel,
  centerSubLabel,
}: Props) {
  const cx = size / 2;
  const cy = size / 2;
  const outerR = (size - 8) / 2;
  const innerR = outerR - strokeWidth;
  const total = data.reduce((s, d) => s + d.value, 0);

  if (total === 0) {
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size}>
          <Circle cx={cx} cy={cy} r={outerR} fill="none" stroke={colors.border} strokeWidth={strokeWidth} />
          <Circle cx={cx} cy={cy} r={innerR} fill={colors.bg} />
        </Svg>
        {centerLabel && (
          <View style={StyleSheet.absoluteFill as any} pointerEvents="none">
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={styles.centerLabel}>{centerLabel}</Text>
              {centerSubLabel && <Text style={styles.centerSub}>{centerSubLabel}</Text>}
            </View>
          </View>
        )}
      </View>
    );
  }

  let startDeg = 0;
  const paths = data.map((slice, i) => {
    const sweep = (slice.value / total) * 360;
    const path = segmentPath(cx, cy, outerR, innerR, startDeg, startDeg + sweep - 1.5);
    startDeg += sweep;
    return <Path key={i} d={path} fill={slice.color} />;
  });

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        {paths}
        <Circle cx={cx} cy={cy} r={innerR} fill={colors.bg} />
      </Svg>
      {centerLabel && (
        <View style={StyleSheet.absoluteFill as any} pointerEvents="none">
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={styles.centerLabel}>{centerLabel}</Text>
            {centerSubLabel && <Text style={styles.centerSub}>{centerSubLabel}</Text>}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  centerLabel: {
    fontSize: fontSize.md,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  centerSub: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 2,
  },
});

