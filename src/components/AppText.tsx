import React, { createContext, useContext } from 'react';
import { Text as RNText, TextProps, StyleSheet } from 'react-native';
import { useTextScale } from '../theme/textScale';

const Nested = createContext(false);
const DEFAULT_SIZE = 14;

/** React Native's Text with the text-size setting applied (see src/theme/textScale.tsx).
 *  A nested Text without its own size inherits the already scaled size of its parent. */
export function Text({ ref, ...props }: TextProps & { ref?: React.Ref<any> }) {
  const f = useTextScale();
  const nested = useContext(Nested);
  if (f === 1) return <RNText ref={ref} {...props} />;
  const flat = StyleSheet.flatten(props.style) ?? {};
  const size = flat.fontSize ?? (nested ? undefined : DEFAULT_SIZE);
  const extra: any = {};
  if (size) extra.fontSize = Math.round(size * f * 10) / 10;
  if (flat.lineHeight) extra.lineHeight = Math.round(flat.lineHeight * f * 10) / 10;
  return (
    <RNText ref={ref} {...props} style={[props.style, extra]}>
      {nested ? props.children : <Nested.Provider value={true}>{props.children}</Nested.Provider>}
    </RNText>
  );
}
export type Text = React.ComponentRef<typeof RNText>;
