import type { LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { colors, fonts, radius, spacing, type } from '@/constants/theme';

type TextFieldProps = TextInputProps & {
  label: string;
  error?: string | null;
  /** One short line under the field (hidden while an error shows). */
  hint?: string;
  /** A Lucide icon inside the field, before the text. */
  icon?: LucideIcon;
};

/** A labelled input: label, field (with focus ring), then the error or a hint. */
export function TextField({
  label,
  error,
  hint,
  icon,
  style,
  onFocus,
  onBlur,
  multiline,
  ...inputProps
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const below = error ?? hint;

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.field,
          multiline && styles.fieldMultiline,
          focused && styles.fieldFocused,
          !!error && styles.fieldError,
        ]}
      >
        {icon ? <Icon icon={icon} size={20} color={focused ? colors.adire : colors.inkMuted} /> : null}
        <TextInput
          placeholderTextColor={colors.inkMuted}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          multiline={multiline}
          style={[styles.input, multiline && styles.inputMultiline, style]}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...inputProps}
        />
      </View>
      {below ? <Text style={[styles.below, !!error && styles.error]}>{below}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.s2 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.ink },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s3,
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.s4,
    backgroundColor: colors.surface,
  },
  // 2px ring without shifting the text: the padding shrinks by the extra pixel.
  fieldFocused: { borderWidth: 2, borderColor: colors.adire, paddingHorizontal: spacing.s4 - 1 },
  fieldMultiline: { alignItems: 'flex-start', paddingVertical: spacing.s3 },
  fieldError: { borderColor: colors.danger },
  input: {
    flex: 1,
    minHeight: 50,
    fontSize: 17,
    fontFamily: fonts.medium,
    color: colors.ink,
    paddingVertical: 0,
  },
  inputMultiline: { minHeight: 88, textAlignVertical: 'top' },
  below: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkMuted },
  error: { color: colors.danger },
});
