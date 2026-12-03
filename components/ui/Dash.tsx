import { View, type ViewStyle } from 'react-native';

import { colors } from '@/constants/theme';

type DashProps = {
  color?: string;
  width?: number;
  height?: number;
  style?: ViewStyle;
};

/**
 * The brand's signature forward stroke, slanted about 15°. Used only as the
 * "now" marker: the current timeline step, the active tab, a progress bar's edge.
 */
export function Dash({ color = colors.laterite, width = 16, height = 4, style }: DashProps) {
  return (
    <View
      accessible={false}
      style={[{ width, height, backgroundColor: color, borderRadius: 1, transform: [{ skewX: '-15deg' }] }, style]}
    />
  );
}
