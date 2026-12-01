'use client';

import { LiveConfirmForm } from '@/components/LiveConfirmForm';
import { confirmCompanyAccount } from '@/lib/confirm';

import { saveCompanyAccount } from './actions';

export function CompanyAccountForm() {
  return (
    <LiveConfirmForm
      action={saveCompanyAccount}
      submitLabel="Change account"
      build={(v) => {
        const n = (v.accountNumber ?? '').trim();
        if (!/^\d{10}$/.test(n)) return { error: 'The account number has 10 digits.' };
        return confirmCompanyAccount({ bankName: v.bankName ?? '', last4: n.slice(-4) });
      }}
    >
      <label>
        Bank
        <input name="bankName" required maxLength={60} />
      </label>
      <label>
        Account number
        <input name="accountNumber" required inputMode="numeric" maxLength={10} autoComplete="off" />
      </label>
      <label>
        Account name
        <input name="accountName" required maxLength={100} />
      </label>
    </LiveConfirmForm>
  );
}
