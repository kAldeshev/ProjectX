import { StyleSheet, StyleProp, ViewStyle } from 'react-native';

/**
 * Android draws the app edge to edge: the system navigation bar (gesture strip or the three
 * buttons) lies over the bottom of the window, and over the bottom of every Modal too.
 * A sheet pinned to the bottom keeps its own bottom padding and adds the bar's height to it,
 * so its last row and buttons stay above the bar while its background still reaches the edge.
 */
export function padBottom(style: StyleProp<ViewStyle>, inset: number): ViewStyle {
  const s = StyleSheet.flatten(style) ?? {};
  const base = s.paddingBottom ?? s.paddingVertical ?? s.padding ?? 0;
  return { paddingBottom: (typeof base === 'number' ? base : 0) + inset };
}
