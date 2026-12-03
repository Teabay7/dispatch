import { router } from 'expo-router';
import { Bike, Package, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthBand } from '@/components/AuthBand';
import { Button } from '@/components/Button';
import { RoleOption } from '@/components/RoleOption';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { brand } from '@/constants/brand';
import { colors, spacing } from '@/constants/theme';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { AppRole } from '@/types';
import { Text } from '@/components/ui/Text';

type SelectableRole = Extract<AppRole, 'customer' | 'rider'>;

export default function ProfileScreen() {
  const { session, profile, roles, refresh } = useSession();
  const existingRoles = new Set(roles.map((r) => r.role));

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [selected, setSelected] = useState<Set<SelectableRole>>(
    () => new Set((['customer', 'rider'] as const).filter((r) => existingRoles.has(r))),
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function toggle(role: SelectableRole) {
    setFormError(null);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(role)) next.delete(role);
      else next.add(role);
      return next;
    });
  }

  async function save() {
    const name = fullName.trim().replace(/\s+/g, ' ');
    if (name.length < 2) {
      setNameError('Enter your full name.');
      return;
    }
    if (selected.size === 0) {
      setFormError(`Choose at least one way to use ${brand.name}.`);
      return;
    }
    const userId = session?.user.id;
    if (!userId) return;

    setSaving(true);
    setNameError(null);
    setFormError(null);

    const { error: profileError } = await supabase
      .from('profiles')
      .update({ full_name: name })
      .eq('id', userId);

    const newRoles = [...selected].filter((r) => !existingRoles.has(r));
    const { error: rolesError } = newRoles.length
      ? await supabase.from('user_roles').insert(newRoles.map((role) => ({ user_id: userId, role })))
      : { error: null };

    if (profileError || rolesError) {
      setSaving(false);
      setFormError('We could not save your details. Check your connection and try again.');
      return;
    }

    const riderOnly = selected.has('rider') && !selected.has('customer') && !existingRoles.has('customer');
    // Reload roles first: the verification screen needs to see the new rider role.
    await refresh();
    setSaving(false);
    // Rider-only users go straight to verification. Users who also chose customer
    // land on home, where the status card offers verification.
    if (riderOnly) {
      router.replace('/rider-kyc');
    }
  }

  return (
    <Screen
      band={<AuthBand title="Tell us about you" subtitle="Two quick questions and you're in." />}
    >
      <TextField
        label="Full name"
        icon={UserRound}
        value={fullName}
        onChangeText={(text) => {
          setFullName(text);
          if (nameError) setNameError(null);
        }}
        placeholder="e.g. Adebayo Okafor"
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        error={nameError}
      />
      <View style={styles.question}>
        <Text style={styles.label}>How will you use {brand.name}?</Text>
        <Text variant="body" style={styles.muted}>
          You can choose both.
        </Text>
      </View>
      <RoleOption
        title="Send packages"
        description="Order deliveries as a customer."
        icon={Package}
        selected={selected.has('customer')}
        locked={existingRoles.has('customer')}
        onToggle={() => toggle('customer')}
      />
      <RoleOption
        title="Deliver and earn"
        description={`Ride with ${brand.name}. An admin approves every rider before they can go online.`}
        icon={Bike}
        selected={selected.has('rider')}
        locked={existingRoles.has('rider')}
        onToggle={() => toggle('rider')}
      />
      {formError ? <Text style={styles.error}>{formError}</Text> : null}
      <Button title="Continue" onPress={save} loading={saving} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  question: { gap: spacing.s1, paddingTop: spacing.s2 },
  label: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: colors.ink },
  muted: { color: colors.inkMuted },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
});
