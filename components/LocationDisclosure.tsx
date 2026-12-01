import { Modal, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { colors, spacing } from '@/constants/theme';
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
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.title} accessibilityRole="header">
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
              <Button title={LOCATION_DISCLOSURE.accept} onPress={() => onAnswer(true)} />
              <Button title={LOCATION_DISCLOSURE.decline} variant="secondary" onPress={() => onAnswer(false)} />
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: spacing.lg },
  sheet: { backgroundColor: colors.background, borderRadius: 16, padding: spacing.lg, gap: spacing.md, maxHeight: '90%' },
  content: { gap: spacing.md },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  body: { fontSize: 16, lineHeight: 22, color: colors.text },
  actions: { gap: spacing.sm },
});
