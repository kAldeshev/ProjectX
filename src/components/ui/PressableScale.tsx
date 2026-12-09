import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, PressableProps, StyleProp, ViewStyle, View } from 'react-native';
import { motion } from '../../theme';
import { haptic } from '../../utils/haptics';

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** How far the control shrinks while held. */
  scaleTo?: number;
  /** Haptic fired on press-in, together with the visual response. */
  feedback?: keyof typeof haptic | null;
  children?: React.ReactNode;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled?.().then(v => { reduceMotion = !!v; }).catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', v => { reduceMotion = !!v; });

/**
 * A button that responds on touch-down: it shrinks on a critically damped spring the instant
 * it is pressed and springs back from wherever it is when released, so it can be pressed again
 * mid-animation. With "reduce motion" on it dims instead of scaling.
 */
export const PressableScale = forwardRef<View, Props>(function PressableScale(
  { style, scaleTo = motion.pressScale, feedback = null, onPressIn, onPressOut, children, ...rest }, ref,
) {
  const v = useRef(new Animated.Value(0)).current; // 0 = rest, 1 = pressed
  const [rm, setRm] = useState(reduceMotion);
  useEffect(() => { setRm(reduceMotion); }, []);

  const to = (toValue: number, cfg = motion.snappy) =>
    Animated.spring(v, { toValue, ...cfg, useNativeDriver: true }).start();

  const animStyle = rm
    ? { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] }) }
    : { transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, scaleTo] }) }] };

  return (
    <AnimatedPressable
      ref={ref as any}
      {...rest}
      style={[style, animStyle]}
      hitSlop={rest.hitSlop ?? 6}
      onPressIn={e => { to(1); if (feedback) haptic[feedback](); onPressIn?.(e); }}
      onPressOut={e => { to(0, motion.default); onPressOut?.(e); }}
    >
      {children}
    </AnimatedPressable>
  );
});
