import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/constants/theme';

import { Icon } from './Icon';
import { toneColors, type Tone } from './StatusPill';
import { Text } from './Text';

type BannerProps = {
  tone: Tone;
  title: string;
  /** One sentence: what happened and what to do. */
  message?: string;
  /** An action under the text, usually a Button. */
  children?: ReactNode;
};

/** A message in a tinted box with an icon. Errors sit next to the thing that failed. */
export function Banner({ tone, title, message, children }: BannerProps) {
  const t = toneColors[tone];
  return (
    <View style={[styles.box, { backgroundColor: t.bg }]} accessibilityRole={tone === 'danger' ? 'alert' : undefined}>
      <View style={styles.row}>
        <Icon icon={t.icon} size={20} color={t.fg} />
        <View style={styles.text}>
          <Text style={[styles.title, { color: t.fg }]}>{title}</Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </View>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.lg, padding: spacing.s4, gap: spacing.s3 },
  row: { flexDirection: 'row', gap: spacing.s3, alignItems: 'flex-start' },
  text: { flex: 1, gap: spacing.s1 },
  title: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  message: { fontSize: 15, lineHeight: 22, color: colors.ink },
});
