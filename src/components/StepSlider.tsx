import React, { useRef, useMemo } from 'react';
import { View, PanResponder, StyleSheet, TouchableOpacity } from 'react-native';
import { Text } from './AppText';
import { useColors } from '../theme/ThemeContext';
import { spacing, fontSize } from '../theme';

/** A slider with a few fixed steps: drag the knob or tap a step. */
export function StepSlider({ steps, value, onChange, labels }: {
  steps: number; value: number; onChange: (i: number) => void; labels?: string[];
}) {
  const colors = useColors();
  const track = useRef<any>(null);
  const box = useRef({ x: 0, w: 1 });
  const last = useRef(value);
  last.current = value;
  // The gesture handler is made once; it must call the latest onChange, not the one of the first render.
  const change = useRef(onChange);
  change.current = onChange;
  const pick = (pageX: number) => {
    const t = Math.min(1, Math.max(0, (pageX - box.current.x) / box.current.w));
    const i = Math.round(t * (steps - 1));
    if (i !== last.current) { last.current = i; change.current(i); }
  };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: e => {
      const x = e.nativeEvent.pageX;
      track.current?.measureInWindow((wx: number, _y: number, w: number) => { box.current = { x: wx, w: Math.max(1, w) }; pick(x); });
    },
    onPanResponderMove: e => pick(e.nativeEvent.pageX),
  }), [steps]);
  const pct = (value / (steps - 1)) * 100;
  return (
    <View>
      <View ref={track} style={styles.area} {...pan.panHandlers}>
        <View style={[styles.line, { backgroundColor: colors.border }]} />
        <View style={[styles.line, { backgroundColor: colors.primary, width: `${pct}%` }]} />
        {Array.from({ length: steps }, (_, i) => (
          <View key={i} style={[styles.dot, { left: `${(i / (steps - 1)) * 100}%`, backgroundColor: i <= value ? colors.primary : colors.border }]} />
        ))}
        <View style={[styles.knob, { left: `${pct}%`, backgroundColor: colors.white, borderColor: colors.primary }]} />
      </View>
      {labels && (
        <View style={styles.labels}>
          {labels.map((l, i) => (
            <TouchableOpacity key={i} style={{ flex: 1 }} onPress={() => onChange(i)} hitSlop={6}>
              <Text style={{ fontSize: fontSize.xs, textAlign: i === 0 ? 'left' : i === labels.length - 1 ? 'right' : 'center',
                color: i === value ? colors.primary : colors.textTertiary, fontWeight: i === value ? '700' : '400' }}>{l}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { height: 36, justifyContent: 'center', marginHorizontal: 12 },
  line: { position: 'absolute', left: 0, height: 4, borderRadius: 2, right: undefined, width: '100%' },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, marginLeft: -4 },
  knob: { position: 'absolute', width: 24, height: 24, borderRadius: 12, marginLeft: -12, borderWidth: 3 },
  labels: { flexDirection: 'row', marginTop: spacing.xs },
});
