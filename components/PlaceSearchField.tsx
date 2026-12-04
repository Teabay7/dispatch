import { LocateFixed, MapPin, Search } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/ui/Icon';
import { colors, fonts, radius, spacing, touch } from '@/constants/theme';
import type { PlaceChoice } from '@/lib/orders';
import { searchPlaces, type Suggestion } from '@/lib/ordersApi';
import { Text } from '@/components/ui/Text';

type PlaceSearchFieldProps = {
  label: string;
  placeholder: string;
  value: PlaceChoice | null;
  onChange: (place: PlaceChoice | null) => void;
  sessionToken: string;
  error?: string | null;
  /** Shows "Use my current location" (pickup only). */
  onUseCurrentLocation?: () => void;
  locating?: boolean;
  disabled?: boolean;
};

const MIN_CHARS = 3;
const DEBOUNCE_MS = 400;

export function PlaceSearchField({
  label,
  placeholder,
  value,
  onChange,
  sessionToken,
  error,
  onUseCurrentLocation,
  locating = false,
  disabled = false,
}: PlaceSearchFieldProps) {
  const [text, setText] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const latestQuery = useRef('');

  // Debounced search; only the newest answer is shown.
  useEffect(() => {
    const query = text.trim();
    latestQuery.current = query;
    if (value || query.length < MIN_CHARS) {
      setSuggestions([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const result = await searchPlaces(query, sessionToken);
      if (latestQuery.current !== query) return;
      setSearching(false);
      setSearchError(result.error);
      setSuggestions(result.data ?? []);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, value, sessionToken]);

  function choose(s: Suggestion) {
    onChange({ kind: 'place', placeId: s.placeId, label: s.secondaryText ? `${s.mainText}, ${s.secondaryText}` : s.mainText });
    setText('');
    setSuggestions([]);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>

      {value ? (
        <View style={[styles.field, styles.chosen, !!error && styles.fieldError]}>
          <Icon icon={MapPin} size={20} color={colors.adire} />
          <Text style={styles.chosenText}>{value.label}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Change ${label.toLowerCase()}`}
            onPress={() => onChange(null)}
            disabled={disabled}
            hitSlop={8}
          >
            <Text style={styles.link}>Change</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={[styles.field, focused && styles.fieldFocused, !!error && styles.fieldError]}>
            <Icon icon={Search} size={20} color={focused ? colors.adire : colors.inkMuted} />
            <TextInput
              value={text}
              onChangeText={setText}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={placeholder}
              placeholderTextColor={colors.inkMuted}
              accessibilityLabel={label}
              autoCorrect={false}
              editable={!disabled}
              style={styles.input}
            />
            {searching ? <ActivityIndicator color={colors.adire} /> : null}
          </View>
          {onUseCurrentLocation ? (
            <Pressable
              accessibilityRole="button"
              onPress={onUseCurrentLocation}
              disabled={disabled || locating}
              style={styles.locationButton}
            >
              {locating ? (
                <ActivityIndicator color={colors.adire} />
              ) : (
                <Icon icon={LocateFixed} size={20} color={colors.adire} />
              )}
              <Text style={styles.link}>{locating ? 'Finding you…' : 'Use my current location'}</Text>
            </Pressable>
          ) : null}
          {suggestions.length > 0 ? (
            <View style={styles.suggestions}>
              {suggestions.map((s, i) => (
                <Pressable
                  key={s.placeId}
                  accessibilityRole="button"
                  onPress={() => choose(s)}
                  style={({ pressed }) => [
                    styles.suggestion,
                    i < suggestions.length - 1 && styles.suggestionDivider,
                    pressed && styles.pressed,
                  ]}
                >
                  <Icon icon={MapPin} size={20} color={colors.inkMuted} />
                  <View style={styles.suggestionText}>
                    <Text style={styles.mainText}>{s.mainText}</Text>
                    {s.secondaryText ? <Text style={styles.secondaryText}>{s.secondaryText}</Text> : null}
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}
          {searchError ? <Text style={styles.error}>{searchError}</Text> : null}
        </>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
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
  fieldError: { borderColor: colors.danger },
  chosen: { borderColor: colors.adire, backgroundColor: colors.adireTint, paddingVertical: spacing.s2 },
  input: { flex: 1, minHeight: 50, fontSize: 17, fontFamily: fonts.medium, color: colors.ink, paddingVertical: 0 },
  chosenText: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.ink },
  link: { fontSize: 15, lineHeight: 22, fontWeight: '700', color: colors.adire },
  locationButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.s2, minHeight: touch.min, alignSelf: 'flex-start' },
  suggestions: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: spacing.s3, minHeight: touch.min, paddingHorizontal: spacing.s4, paddingVertical: spacing.s2 },
  suggestionDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  suggestionText: { flex: 1, gap: 2 },
  pressed: { backgroundColor: colors.surfaceSunken },
  mainText: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.ink },
  secondaryText: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  error: { fontSize: 14, lineHeight: 20, color: colors.danger },
});
