import { StyleSheet, View } from 'react-native';

import { Dash } from '@/components/ui/Dash';
import { colors } from '@/constants/theme';

/** A thin bar; `progress` is between 0 and 1. Its leading edge is the brand dash. */
export function ProgressBar({ progress }: { progress: number }) {
  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <View
      style={styles.track}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
    >
      <View style={[styles.fill, { width: `${percent}%` }]}>
        {percent > 0 && percent < 100 ? <Dash width={10} height={8} style={styles.edge} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceSunken, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.adire, alignItems: 'flex-end' },
  edge: { marginRight: -3 },
});
