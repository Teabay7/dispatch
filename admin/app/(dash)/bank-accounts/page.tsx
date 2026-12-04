import { ConfirmForm } from '@/components/ConfirmForm';
import { confirmBankDecision } from '@/lib/confirm';
import { formatDateTime } from '@/lib/format';
import { requireAdmin } from '@/lib/guard';

import { approveAccount, rejectAccount, revokeAccount } from './actions';
import { Reveal } from './reveal';
import { Badge } from '@/components/Badge';

const STATUSES = ['pending', 'verified', 'rejected', 'revoked', 'replaced'] as const;

export default async function BankAccounts({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'pending' } = await searchParams;
  const { supabase, admin } = await requireAdmin();
  const { data, error } = await supabase.rpc('dash_list_bank_accounts', {
    p_status: (STATUSES as readonly string[]).includes(status) ? status : 'pending',
  });
  return (
    <>
      <h1>Bank accounts</h1>
      <form className="filters">
        <select name="status" defaultValue={status}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button className="secondary">Show</button>
      </form>
      <p className="muted">
        Before approving: do the name enquiry in your bank app, compare it with the KYC name, and phone the rider. Customers pay this
        account.
      </p>
      {error ? <p className="error">Could not load accounts.</p> : null}
      {(data ?? []).map((b) => {
        const name = b.rider_name ?? b.kyc_name ?? 'Rider';
        const own = b.rider_id === admin.id;
        return (
          <div key={b.id} className="card">
            <p>
              <a href={`/riders/${b.rider_id}`}>{name}</a> (KYC name: {b.kyc_name ?? '—'}) · {b.bank_name} <Reveal accountId={b.id} masked={b.account_masked} />
            </p>
            <p className="muted">
              Name given: {b.account_name} · match on submit: <Badge value={b.name_match} /> · <Badge value={b.status} /> · added{' '}
              {formatDateTime(b.created_at)}
              {b.recorded_by ? ` · recorded by ${b.recorded_by}` : ''}
            </p>
            {own ? <p className="muted">Your own account: another admin must review it.</p> : null}
            {!own && b.status === 'pending' ? (
              <>
                <ConfirmForm action={approveAccount} submitLabel="Approve" confirmation={confirmBankDecision('approve', { riderName: name, masked: b.account_masked })}>
                  <input type="hidden" name="accountId" value={b.id} />
                  <label>
                    Name from your name enquiry
                    <input name="verifiedName" required maxLength={100} />
                  </label>
                  <label>
                    Note (needed if the names don't match)
                    <input name="note" maxLength={300} />
                  </label>
                </ConfirmForm>
                <p />
                <ConfirmForm action={rejectAccount} submitLabel="Reject" danger confirmation={confirmBankDecision('reject', { riderName: name, masked: b.account_masked })}>
                  <input type="hidden" name="accountId" value={b.id} />
                  <label>
                    Reason the rider will see
                    <input name="reason" required maxLength={300} />
                  </label>
                </ConfirmForm>
              </>
            ) : null}
            {!own && b.status === 'verified' ? (
              <ConfirmForm action={revokeAccount} submitLabel="Revoke" danger confirmation={confirmBankDecision('revoke', { riderName: name, masked: b.account_masked })}>
                <input type="hidden" name="accountId" value={b.id} />
                <label>
                  Reason
                  <input name="reason" required maxLength={300} />
                </label>
              </ConfirmForm>
            ) : null}
          </div>
        );
      })}
      {(data ?? []).length === 0 && !error ? <p className="muted">Nothing here.</p> : null}
    </>
  );
}
