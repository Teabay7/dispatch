import type { LucideIcon } from 'lucide-react-native';

import { colors } from '@/constants/theme';

export type IconProps = {
  /** A Lucide icon component, e.g. `import { Package } from 'lucide-react-native'`. */
  icon: LucideIcon;
  /** 20 in lists and fields, 24 in tabs and primary buttons. */
  size?: 16 | 20 | 24 | 32;
  color?: string;
};

/** The one way the app draws icons: Lucide, 2px rounded strokes. Decorative unless labelled nearby. */
export function Icon({ icon: Glyph, size = 20, color = colors.ink }: IconProps) {
  return <Glyph size={size} color={color} strokeWidth={2} absoluteStrokeWidth />;
}
