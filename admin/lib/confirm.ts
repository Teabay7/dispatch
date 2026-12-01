// The confirmation shown before every dangerous action: exactly what will happen.
import { formatNaira, paymentPreview } from './money.ts';

export type Confirmation = { title: string; lines: string[]; typeToConfirm?: string };

export function confirmCommissionPayment(p: {
  riderName: string;
  referenceCode: string;
  amountKobo: number;
  owedKobo: number;
}): Confirmation {
  const preview = paymentPreview(p.owedKobo, p.amountKobo);
  const outcome =
    preview.kind === 'partial'
      ? `Partial payment: ${p.riderName} will still owe ${formatNaira(preview.balanceAfterKobo)} and stays blocked if their cycle is due.`
      : preview.kind === 'full'
        ? `Full payment: ${p.riderName} will owe nothing.`
        : `Overpayment: ${formatNaira(-preview.balanceAfterKobo)} is kept as credit for ${p.riderName}.`;
  return {
    title: `Record ${formatNaira(p.amountKobo)} paid by ${p.riderName}`,
    lines: [
      `Adds a payment entry for cycle ${p.referenceCode}. Entries can't be edited or deleted, only reversed.`,
      outcome,
      'It is recorded under your name.',
    ],
    typeToConfirm: formatNaira(p.amountKobo),
  };
}

export function confirmReverseEntry(p: { riderName: string; amountKobo: number; type: string }): Confirmation {
  return {
    title: `Reverse a ${p.type} entry of ${formatNaira(Math.abs(p.amountKobo))} for ${p.riderName}`,
    lines: [
      'Adds an opposite entry. The original stays in the ledger.',
      `${p.riderName}'s balance changes by ${formatNaira(-p.amountKobo)}.`,
      'It is recorded under your name.',
    ],
    typeToConfirm: formatNaira(Math.abs(p.amountKobo)),
  };
}

export function confirmOrderAction(
  action: 'confirm_payment' | 'complete_delivery' | 'arrived_dropoff' | 'cancel',
  p: { reference: string; priceKobo: number; onBehalfOf?: 'customer' | 'rider' },
): Confirmation {
  switch (action) {
    case 'confirm_payment':
      return {
        title: `Confirm payment for ${p.reference}`,
        lines: [
          `Marks ${formatNaira(p.priceKobo)} as paid to the rider. Do this only after checking the rider's bank statement or a resolved dispute.`,
          'If the order is still in progress, the customer gets the delivery PIN. A delivered order counts as a trip for commission.',
        ],
        typeToConfirm: p.reference,
      };
    case 'complete_delivery':
      return {
        title: `Complete delivery for ${p.reference}`,
        lines: ['Marks the order delivered without the PIN. Payment must already be confirmed.'],
        typeToConfirm: p.reference,
      };
    case 'arrived_dropoff':
      return {
        title: `Mark the rider arrived at the drop-off for ${p.reference}`,
        lines: ['Skips the location check. The customer is asked to pay.'],
      };
    case 'cancel':
      return {
        title: `Cancel ${p.reference} on behalf of the ${p.onBehalfOf ?? 'customer'}`,
        lines: [
          'The order ends and any pending offer is withdrawn. An admin cancel is not counted against anyone.',
          'This cannot be undone.',
        ],
        typeToConfirm: p.reference,
      };
  }
}

export function confirmBankDecision(
  decision: 'approve' | 'reject' | 'revoke',
  p: { riderName: string; masked: string },
): Confirmation {
  if (decision === 'approve') {
    return {
      title: `Approve ${p.riderName}'s account ${p.masked}`,
      lines: ['Customers will pay this account. Only approve after the name check and a call to the rider.'],
    };
  }
  if (decision === 'reject') {
    return { title: `Reject ${p.riderName}'s account ${p.masked}`, lines: ['The rider sees your reason and can submit another account.'] };
  }
  return {
    title: `Revoke ${p.riderName}'s account ${p.masked}`,
    lines: ['The rider is taken offline and can\'t go online until a new account is approved.', 'This cannot be undone.'],
    typeToConfirm: 'REVOKE',
  };
}

export function confirmKycDecision(decision: 'approved' | 'rejected', riderName: string): Confirmation {
  return decision === 'approved'
    ? { title: `Approve ${riderName}`, lines: ['They can add a bank account and go online once it is approved.'] }
    : { title: `Reject ${riderName}`, lines: ['If they are online they are taken offline. They see your reason and can resubmit.'] };
}

export function confirmDisputeResolution(p: { reference: string; outcome: 'paid' | 'not_paid'; foundFalse: boolean }): Confirmation {
  return {
    title: `Resolve the dispute on ${p.reference} as ${p.outcome === 'paid' ? 'PAID' : 'NOT PAID'}`,
    lines: [
      p.outcome === 'paid'
        ? 'The payment is confirmed (an in-progress order gets its PIN; a refused order counts as a trip).'
        : 'The order is treated as unpaid (an awaiting order is refused; a delivered order blocks the customer).',
      p.foundFalse ? 'The person who raised it is counted as raising a false dispute.' : 'Nobody is counted as raising a false dispute.',
    ],
    typeToConfirm: p.outcome === 'paid' ? 'PAID' : 'NOT PAID',
  };
}

export function confirmCompanyAccount(p: { bankName: string; last4: string }): Confirmation {
  return {
    title: `Change the company payment account to ${p.bankName} ••••${p.last4}`,
    lines: ['Every rider is shown this account for commission payments from now on.', 'The change is logged with your name.'],
    typeToConfirm: p.last4,
  };
}

export function confirmRoleChange(p: { name: string; role: string; to: 'active' | 'suspended' }): Confirmation {
  return {
    title: `${p.to === 'suspended' ? 'Suspend' : 'Reactivate'} ${p.name} as ${p.role}`,
    lines: [p.to === 'suspended' ? 'They lose that role at once (a rider is taken offline).' : 'They get that role back.'],
    typeToConfirm: p.to === 'suspended' ? 'SUSPEND' : undefined,
  };
}

/** Does what the admin typed match? (Spaces and case don't matter.) */
export function typedMatches(typed: string, expected: string | undefined): boolean {
  if (!expected) return true;
  const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();
  return norm(typed) === norm(expected);
}
