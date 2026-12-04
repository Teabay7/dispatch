import { ShieldCheck } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';
import { StatusPill, type Tone } from '@/components/ui/StatusPill';
import { colors } from '@/constants/theme';
import type { KycCardState } from '@/lib/kyc';
import { Text } from '@/components/ui/Text';

type KycStatusCardProps = {
  state: KycCardState;
  rejectionReason: string | null;
  submittedAt: string | null;
  /** Has an active customer role (suspension is per role, so they can still order). */
  canOrder: boolean;
  onOpenForm: () => void;
};

const TITLES: Record<KycCardState, string> = {
  not_started: 'Verify to start riding',
  pending: 'Verification under review',
  approved: 'Verified rider',
  rejected: 'Verification not approved',
  suspended: 'Rider account suspended',
};

const PILLS: Record<KycCardState, { label: string; tone: Tone }> = {
  not_started: { label: 'Not started', tone: 'warn' },
  pending: { label: 'In review', tone: 'info' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Not approved', tone: 'danger' },
  suspended: { label: 'Suspended', tone: 'danger' },
};

export function KycStatusCard({ state, rejectionReason, submittedAt, canOrder, onOpenForm }: KycStatusCardProps) {
  return (
    <Card>
      <View style={styles.header}>
        <Text variant="label" style={styles.muted}>
          Rider verification
        </Text>
        <StatusPill tone={PILLS[state].tone} label={PILLS[state].label} />
      </View>
      <Text variant="title2" style={styles.ink}>
        {TITLES[state]}
      </Text>

      {state === 'not_started' ? (
        <Text style={styles.body}>
          Add your ID photo, a selfie and your bike details. An admin reviews every rider before they can go online.
        </Text>
      ) : null}

      {state === 'pending' ? (
        <Text style={styles.body}>
          Submitted {submittedAt ? formatDate(submittedAt) : ''}. An admin will review it; check back here for the
          result. Your details cannot be changed while they are under review.
        </Text>
      ) : null}

      {state === 'approved' ? (
        <Text style={styles.body}>You are approved. Add a bank account for customers to pay into, then go online.</Text>
      ) : null}

      {state === 'rejected' ? (
        <Banner tone="danger" title="Reason" message={rejectionReason ?? undefined} />
      ) : null}

      {state === 'suspended' ? (
        <Text style={styles.body}>
          Your rider account is suspended, so you cannot go online or submit verification.
          {canOrder ? ' You can still order deliveries.' : ''}
        </Text>
      ) : null}

      {state === 'not_started' ? <Button title="Start verification" icon={ShieldCheck} onPress={onOpenForm} /> : null}
      {state === 'rejected' ? <Button title="Fix and resubmit" onPress={onOpenForm} /> : null}
    </Card>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ink: { color: colors.ink },
  muted: { color: colors.inkMuted },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
});
