import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { brand } from '@/constants/brand';
import { colors, onDeep } from '@/constants/theme';

import { Text } from './Text';

type LogoProps = {
  /** Height of the mark in px; the wordmark scales with it. */
  size?: number;
  /** `deep` is for adire-deep bands: white D, light laterite dash. */
  tone?: 'light' | 'deep';
  /** Mark only (app icon style), without the wordmark. */
  markOnly?: boolean;
};

/** The dash mark (a forward stroke leaving a solid D) plus the wordmark from `brand`. */
export function Logo({ size = 28, tone = 'light', markOnly = false }: LogoProps) {
  const d = tone === 'deep' ? onDeep.text : colors.adire;
  const dash = tone === 'deep' ? onDeep.dash : colors.laterite;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.2 }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={brand.name}
    >
      <Svg width={(size * 51.6) / 40} height={size} viewBox="2.4 12 51.6 40">
        <Path fill={dash} d="M5 27h15l-2.6 10H2.4z" />
        <Path fill={d} fillRule="evenodd" d="M23 12h11a20 20 0 0 1 0 40H23zM31 22h3a10 10 0 0 1 0 20h-3z" />
      </Svg>
      {markOnly ? null : (
        <Text
          variant="title2"
          style={{ fontSize: size * 0.92, lineHeight: size * 1.1, letterSpacing: -size * 0.02, color: tone === 'deep' ? onDeep.text : colors.ink }}
        >
          {brand.wordmark}
        </Text>
      )}
    </View>
  );
}
