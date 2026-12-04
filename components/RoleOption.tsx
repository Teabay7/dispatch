import { Check, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { colors, radius, spacing } from '@/constants/theme';

type RoleOptionProps = {
  title: string;
  description: string;
  /** A Lucide icon for the role (e.g. Package, Bike). */
  icon?: LucideIcon;
  selected: boolean;
  /** Already on the account; shown as selected and can't be removed here. */
  locked?: boolean;
  onToggle: () => void;
};

/** A large tappable card that turns a role on or off (a checkbox to screen readers). */
export function RoleOption({ title, description, icon, selected, locked = false, onToggle }: RoleOptionProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`${title}. ${description}`}
      accessibilityState={{ checked: selected, disabled: locked }}
      onPress={onToggle}
      disabled={locked}
      style={({ pressed }) => [styles.card, selected && styles.cardSelected, pressed && styles.pressed]}
    >
      {icon ? (
        <View style={[styles.iconTile, selected && styles.iconTileSelected]}>
          <Icon icon={icon} size={24} color={selected ? colors.onAdire : colors.adire} />
        </View>
      ) : null}
      <View style={styles.textBlock}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
        {locked ? <Text style={styles.locked}>Already on your account</Text> : null}
      </View>
      <View style={[styles.box, selected && styles.boxSelected]}>
        {selected ? <Icon icon={Check} size={16} color={colors.onAdire} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: spacing.s3,
    padding: spacing.s4,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  cardSelected: { borderWidth: 2, padding: spacing.s4 - 1, borderColor: colors.adire, backgroundColor: colors.adireTint },
  pressed: { opacity: 0.85 },
  iconTile: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.adireTint,
  },
  iconTileSelected: { backgroundColor: colors.adire },
  textBlock: { flex: 1, gap: 2 },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: colors.ink },
  description: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  locked: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.adire, marginTop: 2 },
  box: {
    width: 24,
    height: 24,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxSelected: { borderColor: colors.adire, backgroundColor: colors.adire },
});
