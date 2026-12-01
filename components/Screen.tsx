import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { colors, spacing } from '@/constants/theme';

type ScreenProps = {
  children: ReactNode;
  /** Full-width block above the padded content (the home band). Scrolls with the page. */
  band?: ReactNode;
  /** Inside the tab bar, which already clears the bottom of the screen. */
  inTabs?: boolean;
};

/** Standard page wrapper: safe area, keyboard avoidance, scrolling, the ground colour and the 16px gutter. */
export function Screen({ children, band, inTabs = false }: ScreenProps) {
  const edges: Edge[] = inTabs ? ['left', 'right'] : ['bottom', 'left', 'right'];
  return (
    <SafeAreaView style={styles.safe} edges={edges}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {band}
          <View style={styles.content}>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scroll: { flexGrow: 1 },
  content: { padding: spacing.s4, gap: spacing.s4, flexGrow: 1 },
});
