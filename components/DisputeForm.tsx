import { useState } from 'react';
import { TriangleAlert } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { TextField } from '@/components/TextField';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';
import { brand } from '@/constants/brand';
import { colors, radius, spacing, touch } from '@/constants/theme';
import { disputeDetailsError, disputeReasons, type DisputeReason, type DisputeRole } from '@/lib/delivery';
import { raisePaymentDispute } from '@/lib/deliveryApi';
import { Text } from '@/components/ui/Text';

type DisputeFormProps = {
  orderId: string;
  role: DisputeRole;
  onDone: () => void;
};

/** "Report a payment problem": a reason and optional details. Text only in the pilot. */
export function DisputeForm({ orderId, role, onDone }: DisputeFormProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<DisputeReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <Button title="Report a payment problem" icon={TriangleAlert} variant="secondary" onPress={() => setOpen(true)} />
    );
  }

  async function submit() {
    if (!reason) {
      setError('Choose a reason');
      return;
    }
    const detailsError = disputeDetailsError(details);
    if (detailsError) {
      setError(detailsError);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await raisePaymentDispute(orderId, reason, details);
    setBusy(false);
    if (result.error !== null) {
      setError(result.error);
      return;
    }
    setOpen(false);
    onDone();
  }

  return (
    <Card tone="sunken">
      <Text variant="headline" style={styles.title}>
        Report a payment problem
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="What went wrong?" style={styles.reasons}>
        <Text style={styles.label}>What went wrong?</Text>
        {disputeReasons(role).map((r) => {
          const selected = reason === r.code;
          return (
            <Pressable
              key={r.code}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: busy }}
              onPress={() => setReason(r.code)}
              disabled={busy}
              style={({ pressed }) => [styles.reason, selected && styles.reasonSelected, pressed && styles.pressed]}
            >
              <View style={[styles.radio, selected && styles.radioSelected]}>
                {selected ? <View style={styles.radioDot} /> : null}
              </View>
              <Text style={styles.reasonText}>{r.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextField
        label="Details (optional)"
        value={details}
        onChangeText={setDetails}
        placeholder="For example: when you paid and from which bank"
        multiline
        maxLength={500}
      />
      <Text style={styles.muted}>Don't include phone or account numbers. {brand.name} will contact you.</Text>
      {error ? <Banner tone="danger" title={error} /> : null}
      <Button title={`Send to ${brand.name}`} onPress={submit} loading={busy} />
      <Button title="Back" variant="ghost" onPress={() => setOpen(false)} disabled={busy} />
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.ink },
  reasons: { gap: spacing.s2 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.ink },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s3,
    minHeight: touch.min,
    paddingHorizontal: spacing.s4,
    paddingVertical: spacing.s2,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  reasonSelected: { borderWidth: 2, borderColor: colors.adire, paddingHorizontal: spacing.s4 - 1 },
  pressed: { opacity: 0.85 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.adire },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.adire },
  reasonText: { flex: 1, fontSize: 15, lineHeight: 22, color: colors.ink },
  muted: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
});
