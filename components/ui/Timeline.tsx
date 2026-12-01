import { StyleSheet, View } from 'react-native';

import { colors, spacing } from '@/constants/theme';

import { Dash } from './Dash';
import { Text } from './Text';

export type TimelineStep = { key: string; label: string; detail?: string };

type TimelineProps = {
  steps: TimelineStep[];
  /** Index of the current step. Steps before it are done; after it, still to come. */
  current: number;
};

/**
 * Order and job progress. Done steps are adire dots, the current step is the
 * laterite dash (the brand's "now" marker), future steps are rings.
 */
export function Timeline({ steps, current }: TimelineProps) {
  return (
    <View accessibilityRole="list">
      {steps.map((step, i) => {
        const state = i < current ? 'done' : i === current ? 'now' : 'next';
        const last = i === steps.length - 1;
        return (
          <View
            key={step.key}
            style={styles.row}
            accessible
            accessibilityLabel={`${step.label}${state === 'done' ? ', done' : state === 'now' ? ', current step' : ''}`}
          >
            <View style={styles.rail}>
              <View style={styles.markerBox}>
                {state === 'now' ? (
                  <Dash width={18} height={5} />
                ) : (
                  <View style={[styles.dot, state === 'done' ? styles.dotDone : styles.dotNext]} />
                )}
              </View>
              {last ? null : <View style={[styles.line, i < current && styles.lineDone]} />}
            </View>
            <View style={[styles.text, !last && styles.textGap]}>
              <Text style={[styles.label, state === 'next' && styles.labelNext, state === 'now' && styles.labelNow]}>
                {step.label}
              </Text>
              {step.detail ? <Text style={styles.detail}>{step.detail}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.s3 },
  rail: { width: 20, alignItems: 'center' },
  markerBox: { height: 22, justifyContent: 'center', alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotDone: { backgroundColor: colors.adire },
  dotNext: { borderWidth: 2, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  line: { flex: 1, width: 2, backgroundColor: colors.line, marginVertical: 2 },
  lineDone: { backgroundColor: colors.adire },
  text: { flex: 1 },
  textGap: { paddingBottom: spacing.s4 },
  label: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  labelNow: { color: colors.ink },
  labelNext: { color: colors.inkMuted, fontWeight: '500' },
  detail: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
});
