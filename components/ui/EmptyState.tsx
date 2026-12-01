import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { colors, spacing } from '@/constants/theme';

import { Button } from './Button';
import { Icon } from './Icon';
import { Text } from './Text';

type EmptyStateProps = {
  icon: LucideIcon;
  /** One line: what will appear here. */
  message: string;
  actionTitle?: string;
  onAction?: () => void;
};

export function EmptyState({ icon, message, actionTitle, onAction }: EmptyStateProps) {
  return (
    <View style={styles.box}>
      <View style={styles.badge}>
        <Icon icon={icon} size={24} color={colors.adire} />
      </View>
      <Text style={styles.message}>{message}</Text>
      {actionTitle && onAction ? <Button title={actionTitle} variant="secondary" onPress={onAction} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: spacing.s4, paddingVertical: spacing.s6, paddingHorizontal: spacing.s4 },
  badge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.adireTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: { fontSize: 15, lineHeight: 22, color: colors.inkMuted, textAlign: 'center' },
});
