import { Landmark } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { StatusPill, type Tone } from '@/components/ui/StatusPill';
import { colors, radius, spacing } from '@/constants/theme';
import { maskAccountNumber, type BankAccountRow, type BankCardState } from '@/lib/bankAccount';
import { Text } from '@/components/ui/Text';

type BankAccountCardProps = {
  state: BankCardState;
  onOpenForm: () => void;
};

const PILLS: Record<BankCardState['kind'], { label: string; tone: Tone }> = {
  none: { label: 'Not added', tone: 'warn' },
  pending: { label: 'In review', tone: 'info' },
  rejected: { label: 'Not approved', tone: 'danger' },
  revoked: { label: 'Removed', tone: 'danger' },
  verified: { label: 'Verified', tone: 'success' },
};

/** The rider's receiving account on home. Numbers are always shown masked here. */
export function BankAccountCard({ state, onOpenForm }: BankAccountCardProps) {
  return (
    <Card>
      <View style={styles.header}>
        <Text variant="label" style={styles.muted}>
          Where customers pay you
        </Text>
        <StatusPill tone={PILLS[state.kind].tone} label={PILLS[state.kind].label} />
      </View>

      {state.kind === 'none' ? (
        <>
          <Text variant="headline" style={styles.ink}>Add your bank account</Text>
          <Text style={styles.body}>
            Customers pay you straight into this account at delivery. An admin checks it before you can go online.
          </Text>
          <Button title="Add bank account" icon={Landmark} onPress={onOpenForm} />
        </>
      ) : null}

      {state.kind === 'pending' ? (
        <>
          <Text variant="headline" style={styles.ink}>Bank account under review</Text>
          <AccountLine account={state.pending} />
          <Text style={styles.body}>
            An admin will check that the account is in your name. You can go online once it is approved.
          </Text>
          <Button title="Fix a mistake" variant="secondary" onPress={onOpenForm} />
        </>
      ) : null}

      {state.kind === 'rejected' ? (
        <>
          <Text variant="headline" style={styles.ink}>Bank account not approved</Text>
          <AccountLine account={state.latest} />
          <Banner tone="danger" title="Reason" message={state.latest.reason ?? undefined} />
          <Button title="Add another account" onPress={onOpenForm} />
        </>
      ) : null}

      {state.kind === 'revoked' ? (
        <>
          <Text variant="headline" style={styles.ink}>Bank account removed</Text>
          <AccountLine account={state.latest} />
          <Banner tone="danger" title="Reason" message={state.latest.reason ?? undefined} />
          <Text style={styles.body}>You cannot go online until a new account is approved.</Text>
          <Button title="Add a new account" onPress={onOpenForm} />
        </>
      ) : null}

      {state.kind === 'verified' ? (
        <>
          <AccountLine account={state.verified} />
          {state.pending ? (
            <Text style={styles.body}>
              Change under review: {state.pending.bank_name} {maskAccountNumber(state.pending.account_number)}. Customers
              keep paying into your current account until it is approved.
            </Text>
          ) : null}
          {state.rejectedChange ? (
            <Banner
              tone="danger"
              title="Your account change was not approved"
              message={state.rejectedChange.reason ?? undefined}
            />
          ) : null}
          <Button title="Change bank account" variant="secondary" onPress={onOpenForm} />
        </>
      ) : null}
    </Card>
  );
}

function AccountLine({ account }: { account: BankAccountRow }) {
  return (
    <View style={styles.accountLine}>
      <Icon icon={Landmark} size={20} color={colors.adire} />
      <View style={styles.accountText}>
        <Text style={styles.accountMain}>
          {account.bank_name} · {maskAccountNumber(account.account_number)}
        </Text>
        <Text style={styles.accountName}>{account.account_name}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s3 },
  ink: { color: colors.ink },
  muted: { color: colors.inkMuted },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
  accountLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s3,
    backgroundColor: colors.surfaceSunken,
    borderRadius: radius.md,
    padding: spacing.s3,
  },
  accountText: { flex: 1, gap: 2 },
  accountMain: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  accountName: { fontSize: 14, lineHeight: 20, color: colors.inkMuted },
});
