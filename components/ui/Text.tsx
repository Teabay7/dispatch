import { createContext, useContext } from 'react';
import { StyleSheet, Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { sansFamily, type as typeScale, type TypeVariant } from '@/constants/theme';

export type TextProps = RNTextProps & {
  /** A style from the type scale. Without it, text is Manrope at the size given in `style`. */
  variant?: TypeVariant;
};

// Nested Text inherits its parent's font unless it sets a weight or family itself.
const InsideText = createContext(false);

/**
 * Drop-in replacement for React Native's Text that sets the brand fonts.
 * Custom font files carry their own weight, so `fontWeight` in a style is
 * turned into the matching Manrope file and then removed.
 */
export function Text({ variant, style, ...rest }: TextProps) {
  const nested = useContext(InsideText);
  const flat = (StyleSheet.flatten([variant ? typeScale[variant] : null, style]) ?? {}) as TextStyle;
  const { fontWeight, fontFamily, ...others } = flat;
  const family =
    fontFamily && !fontFamily.startsWith('Manrope')
      ? fontFamily // the display face or another named face wins
      : fontWeight !== undefined
        ? sansFamily(fontWeight)
        : (fontFamily ?? (nested ? undefined : sansFamily(500)));
  const text = <RNText {...rest} style={[others, family ? { fontFamily: family } : null]} />;
  return nested ? text : <InsideText.Provider value>{text}</InsideText.Provider>;
}
