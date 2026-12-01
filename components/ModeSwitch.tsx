import { Bike, Package } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { colors, onDeep, radius, spacing, touch } from '@/constants/theme';
import type { AppMode } from '@/lib/mode';

const OPTIONS: { mode: AppMode; label: string; icon: typeof Package }[] = [
  { mode: 'customer', label: 'Customer', icon: Package },
  { mode: 'rider', label: 'Rider', icon: Bike },
];

type ModeSwitchProps = { mode: AppMode; onChange: (mode: AppMode) => void };

/** Customer / Rider switch for accounts that hold both roles. Sits on the adire-deep home band. */
export function ModeSwitch({ mode, onChange }: ModeSwitchProps) {
  return (
    <View style={styles.track} accessibilityRole="tablist">
      {OPTIONS.map((o) => {
        const selected = o.mode === mode;
        return (
          <Pressable
            key={o.mode}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.mode)}
            style={[styles.option, selected && styles.selected]}
          >
            <Icon icon={o.icon} size={20} color={selected ? deepInk : onDeep.text} />
            <Text style={[styles.label, { color: selected ? deepInk : onDeep.text }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// Selected segment is white on the deep band, so its text is the deep brand colour.
const deepInk = colors.adireDeep;

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: onDeep.wash,
    borderRadius: radius.full,
    padding: 4,
    gap: 4,
  },
  option: {
    flex: 1,
    minHeight: touch.min - 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.s2,
    borderRadius: radius.full,
  },
  selected: { backgroundColor: colors.surface },
  label: { fontSize: 15, fontWeight: '700' },
});
