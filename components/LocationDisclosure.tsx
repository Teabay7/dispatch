import { MapPin } from 'lucide-react-native';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Icon } from '@/components/ui/Icon';
import { colors, radius, shadow, spacing } from '@/constants/theme';
import { LOCATION_DISCLOSURE } from '@/lib/riderOnline';
import { Text } from '@/components/ui/Text';

type LocationDisclosureProps = {
  visible: boolean;
  /** Called with true for "Continue", false for "Not now" or closing. */
  onAnswer: (accepted: boolean) => void;
  /** Read-only view (from "What we share"): only a Close button. */
  infoOnly?: boolean;
};

/**
 * Shown before the location permission prompt: what Dispatch collects, when and why.
 * Google Play requires this "prominent disclosure" in the app itself.
 */
export function LocationDisclosure({ visible, onAnswer, infoOnly = false }: LocationDisclosureProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => onAnswer(false)}>
      <View style={styles.backdrop}>
        <View style={styles.scrim} />
        <View style={[styles.sheet, shadow.sheet]}>
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.iconTile}>
              <Icon icon={MapPin} size={24} color={colors.adire} />
            </View>
            <Text variant="title2" style={styles.title} accessibilityRole="header">
              {LOCATION_DISCLOSURE.title}
            </Text>
            {LOCATION_DISCLOSURE.paragraphs.map((p) => (
              <Text key={p} style={styles.body}>
                {p}
              </Text>
            ))}
          </ScrollView>
          {infoOnly ? (
            <Button title="Close" variant="secondary" onPress={() => onAnswer(false)} />
          ) : (
            <View style={styles.actions}>
              <Button title={LOCATION_DISCLOSURE.accept} size="rider" onPress={() => onAnswer(true)} />
              <Button title={LOCATION_DISCLOSURE.decline} variant="ghost" onPress={() => onAnswer(false)} />
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.s4 },
  // A deep-brand scrim from the tokens, dimmed with opacity.
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.adireDeep, opacity: 0.6 },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.s5,
    gap: spacing.s4,
    maxHeight: '90%',
  },
  content: { gap: spacing.s3 },
  iconTile: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.adireTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: colors.ink },
  body: { fontSize: 16, lineHeight: 24, color: colors.ink },
  actions: { gap: spacing.s2 },
});
