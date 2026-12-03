// Dispatch design tokens. Values come from the approved Design System
// (tokens.json in the brand artifact). Screens use these names only: no hex
// values anywhere else in the app.

import type { TextStyle } from 'react-native';

/** Brand palette, light and dark. The app runs light for now; dark is ready. */
export const palette = {
  light: {
    ground: '#f4f5fa',
    surface: '#ffffff',
    surfaceSunken: '#eceef6',
    line: '#d9dceb',
    lineStrong: '#858ba8',
    ink: '#121635',
    inkMuted: '#565c7e',
    adire: '#263682',
    onAdire: '#ffffff',
    adireTint: '#e4e8fa',
    adireDeep: '#141c4d',
    laterite: '#b4401a',
    onLaterite: '#ffffff',
    lateriteTint: '#fbe7de',
    success: '#0b6a6e',
    successTint: '#ddf1f1',
    warn: '#8a5a00',
    warnFill: '#f4b63f',
    warnTint: '#fdf1d8',
    danger: '#b3202e',
    dangerTint: '#fbe4e6',
  },
  dark: {
    ground: '#0d1023',
    surface: '#161a33',
    surfaceSunken: '#1e2342',
    line: '#2c3256',
    lineStrong: '#6a7198',
    ink: '#eef0fb',
    inkMuted: '#a9afcf',
    adire: '#8c9cf5',
    onAdire: '#0d1023',
    adireTint: '#222a5c',
    adireDeep: '#222d73',
    laterite: '#f08a5d',
    onLaterite: '#0d1023',
    lateriteTint: '#3a2219',
    success: '#5cc9cb',
    successTint: '#12363a',
    warn: '#f4b63f',
    warnFill: '#f4b63f',
    warnTint: '#3a2c10',
    danger: '#ff7a84',
    dangerTint: '#3c1a1f',
  },
} as const;

export type ColorName = keyof typeof palette.light;

/** Colours on `adire-deep` (brand bands): white text, light laterite dash. */
export const onDeep = {
  text: '#ffffff',
  textMuted: '#c5cbec',
  dash: '#f08a5d',
  /** Translucent white wash for controls on the band (the mode switch track). */
  wash: 'rgba(255,255,255,0.12)',
} as const;

const light = palette.light;

/**
 * Active colours. The first block keeps the names screens used before the
 * redesign, mapped onto the new palette, so every screen picks up the brand at
 * once; later stages move screens to the token names below them.
 */
export const colors = {
  background: light.ground,
  text: light.ink,
  muted: light.inkMuted,
  border: light.lineStrong,
  primary: light.adire,
  primaryText: light.onAdire,
  ...light,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  // Token scale space-1 … space-7.
  s1: 4,
  s2: 8,
  s3: 12,
  s4: 16,
  s5: 24,
  s6: 32,
  s7: 48,
} as const;

export const radius = { sm: 6, md: 10, lg: 14, full: 999 } as const;

/** Minimum touch heights: 48 everywhere, 56 for rider primary actions. */
export const touch = { min: 48, rider: 56 } as const;

/** Font families loaded in the root layout (see `fontAssets`). */
export const fonts = {
  display: 'BricolageGrotesque_700Bold',
  medium: 'Manrope_500Medium',
  bold: 'Manrope_700Bold',
  extraBold: 'Manrope_800ExtraBold',
} as const;

/** Picks the Manrope file for a weight (custom fonts ignore `fontWeight` on Android). */
export function sansFamily(weight: TextStyle['fontWeight']): string {
  const w = typeof weight === 'number' ? weight : weight === 'bold' ? 700 : Number(weight) || 500;
  if (w >= 800) return fonts.extraBold;
  if (w >= 600) return fonts.bold;
  return fonts.medium;
}

/** Type scale from the design system. */
export const type = {
  display: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, letterSpacing: -0.8 },
  title1: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  title2: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
  headline: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24 },
  bodyLg: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 24 },
  body: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, letterSpacing: 0.26, textTransform: 'uppercase' },
  caption: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
  money: { fontFamily: fonts.extraBold, fontSize: 26, lineHeight: 32, letterSpacing: -0.26, fontVariant: ['tabular-nums'] },
  code: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, letterSpacing: 1.2, fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

export const shadow = {
  card: {
    shadowColor: light.adireDeep,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  sheet: {
    shadowColor: light.adireDeep,
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -6 },
    elevation: 12,
  },
} as const;
