import { Check, ChevronDown, Landmark, Search, X } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { colors, fonts, radius, spacing, touch } from '@/constants/theme';
import { filterBanks, OTHER_BANK } from '@/lib/bankAccount';

type BankPickerProps = {
  value: string;
  onChange: (bank: string) => void;
  error?: string | null;
  disabled?: boolean;
};

export function BankPicker({ value, onChange, error, disabled = false }: BankPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const options = filterBanks(query);

  function close() {
    setOpen(false);
    setQuery('');
  }

  function choose(bank: string) {
    onChange(bank);
    close();
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Bank</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? `Bank: ${value}. Change bank` : 'Choose your bank'}
        onPress={() => setOpen(true)}
        disabled={disabled}
        style={({ pressed }) => [styles.field, !!error && styles.fieldError, pressed && styles.pressed]}
      >
        <Icon icon={Landmark} size={20} color={value ? colors.adire : colors.inkMuted} />
        <Text style={[styles.value, !value && styles.placeholder]}>
          {value === OTHER_BANK ? 'Other (type the name)' : value || 'Choose your bank'}
        </Text>
        <Icon icon={ChevronDown} size={20} color={colors.inkMuted} />
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Modal visible={open} animationType="slide" onRequestClose={close}>
        <SafeAreaView style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text variant="title2" style={styles.ink} accessibilityRole="header">
              Choose your bank
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={8} style={styles.close}>
              <Icon icon={X} size={24} color={colors.ink} />
            </Pressable>
          </View>

          <View style={styles.search}>
            <Icon icon={Search} size={20} color={colors.inkMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search banks"
              placeholderTextColor={colors.inkMuted}
              accessibilityLabel="Search banks"
              autoCorrect={false}
              style={styles.searchInput}
            />
          </View>

          <FlatList
            data={options}
            keyExtractor={(item) => item}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const selected = item === value;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => choose(item)}
                  style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && styles.pressed]}
                >
                  <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                    {item === OTHER_BANK ? 'Other (type the name)' : item}
                  </Text>
                  {selected ? <Icon icon={Check} size={20} color={colors.adire} /> : null}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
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
  fieldError: { borderColor: colors.danger },
  pressed: { backgroundColor: colors.surfaceSunken },
  value: { flex: 1, fontSize: 17, lineHeight: 24, fontWeight: '700', color: colors.ink },
  placeholder: { fontWeight: '500', color: colors.inkMuted },
  error: { fontSize: 14, lineHeight: 20, color: colors.danger },
  sheet: { flex: 1, backgroundColor: colors.ground, paddingHorizontal: spacing.s4, gap: spacing.s4 },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.s4,
  },
  ink: { color: colors.ink },
  close: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  search: {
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
  searchInput: { flex: 1, minHeight: 50, fontSize: 17, fontFamily: fonts.medium, color: colors.ink, paddingVertical: 0 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s3,
    minHeight: touch.min + 8,
    paddingHorizontal: spacing.s3,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  optionSelected: { backgroundColor: colors.adireTint },
  optionText: { flex: 1, fontSize: 17, lineHeight: 24, color: colors.ink },
  optionTextSelected: { fontWeight: '700', color: colors.adire },
});
