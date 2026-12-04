import { Landmark, Receipt } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { ProgressBar } from '@/components/ProgressBar';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { ListRow } from '@/components/ui/ListRow';
import { StatusPill } from '@/components/ui/StatusPill';
import { colors, radius, spacing, type } from '@/constants/theme';
import { Text } from '@/components/ui/Text';
import {
  formatNaira,
  hasCompanyAccount,
  owedLine,
  tripsLine,
  type CommissionCardState,
  type CompanyAccount,
  type EntryRow,
} from '@/lib/commission';

type CommissionCardProps = {
  state: CommissionCardState;
  company: CompanyAccount | null;
  /** Recorded payments, newest first: the rider's receipts. */
  recentPayments: EntryRow[];
};

export function CommissionCard({ state, company, recentPayments }: CommissionCardProps) {
  const due = state.kind === 'due';
  return (
    <Card>
      <View style={styles.header}>
        <Text variant="label" style={styles.muted}>
          Dispatch commission
        </Text>
        <StatusPill tone={due ? 'danger' : 'success'} label={due ? 'Payment due' : 'Cycle open'} />
      </View>

      {state.kind === 'open' ? (
        <>
          <Text variant="headline" style={styles.ink}>
            {tripsLine(state.tripCount, state.tripsRequired)} · {owedLine(state.balanceKobo)}
          </Text>
          <ProgressBar progress={state.tripsRequired > 0 ? state.tripCount / state.tripsRequired : 0} />
          <Text style={styles.body}>
            After {state.tripsRequired} trips, pay what you owe before you can go online again.
          </Text>
        </>
      ) : (
        <>
          <View style={styles.owed}>
            <Text style={styles.body}>Commission due</Text>
            <Text variant="money" style={styles.ink}>
              {formatNaira(state.owedKobo)}
            </Text>
          </View>
          {state.receivedSinceDueKobo > 0 ? (
            <Text style={styles.body}>
              {formatNaira(state.receivedSinceDueKobo)} received so far. {formatNaira(state.owedKobo)} left to pay.
            </Text>
          ) : null}
          <Text style={styles.body}>You have finished {state.tripsRequired} trips. Pay by bank transfer to:</Text>
          {hasCompanyAccount(company) ? (
            <View style={styles.payBox}>
              <View style={styles.payTitle}>
                <Icon icon={Landmark} size={20} color={colors.adire} />
                <Text style={styles.payLine}>{company.bank_name}</Text>
              </View>
              <Text
                style={styles.payNumber}
                selectable
                accessibilityLabel={`Account number ${company.account_number.split('').join(' ')}`}
              >
                {company.account_number}
              </Text>
              <Text style={[styles.payLine, styles.bold]}>{company.account_name}</Text>
            </View>
          ) : (
            <Text style={styles.body}>Contact Dispatch support for the account details.</Text>
          )}
          <View style={styles.referenceBox}>
            <Text style={styles.referenceLabel}>Write this reference in the transfer narration</Text>
            <Text style={styles.reference} selectable>
              {state.referenceCode}
            </Text>
          </View>
          <Text style={styles.body}>
            You can go online again after Dispatch records your payment. Pay the full amount: part payments are
            recorded but you stay offline until it is all paid.
          </Text>
        </>
      )}

      {recentPayments.length > 0 ? (
        <View>
          <Text variant="label" style={[styles.muted, styles.receiptsLabel]}>
            Payments recorded
          </Text>
          {recentPayments.map((p, i) => (
            <ListRow
              key={p.id}
              icon={Receipt}
              title={formatNaira(-p.amount_kobo)}
              subtitle={formatDate(p.paid_at ?? p.created_at)}
              divider={i < recentPayments.length - 1}
            />
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s3 },
  ink: { color: colors.ink },
  muted: { color: colors.inkMuted },
  bold: { fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
  owed: { gap: 2 },
  payBox: { backgroundColor: colors.adireTint, borderRadius: radius.md, padding: spacing.s4, gap: spacing.s1 },
  payTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.s2 },
  payLine: { fontSize: 15, lineHeight: 22, color: colors.ink },
  payNumber: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: 2,
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  referenceBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    padding: spacing.s3,
    gap: spacing.s1,
  },
  referenceLabel: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.inkMuted },
  reference: { ...type.code, fontSize: 22, lineHeight: 28, color: colors.adire },
  receiptsLabel: { marginTop: spacing.s2 },
});
