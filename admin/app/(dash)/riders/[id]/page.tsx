import { ConfirmForm } from '@/components/ConfirmForm';
import { confirmKycDecision, confirmRoleChange } from '@/lib/confirm';
import { formatDateTime, maskPhone } from '@/lib/format';
import { requireAdmin } from '@/lib/guard';

import { reviewKyc, setRoleStatus } from '../actions';
import { KycPhotos } from './photos';

export default async function Rider({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, admin } = await requireAdmin();
  const [{ data: rider }, { data: profile }, { data: roles }, { data: banks }] = await Promise.all([
    supabase.from('rider_details').select('*').eq('user_id', id).maybeSingle(),
    supabase.from('profiles').select('full_name, phone').eq('id', id).maybeSingle(),
    supabase.from('user_roles').select('role, status, suspended_reason').eq('user_id', id),
    supabase.rpc('dash_list_bank_accounts', { p_rider_id: id }),
  ]);
  if (!rider) return <p className="error">Rider not found.</p>;
  const name = rider.full_name ?? 'this rider';
  const isSelf = id === admin.id;

  return (
    <>
      <h1>{rider.full_name}</h1>
      <div className="card">
        <p>
          Plate {rider.plate_number} · {rider.bike_make_model} ({rider.bike_colour}) · phone {maskPhone(profile?.phone)}
        </p>
        <p>
          KYC <span className="badge">{rider.kyc_status}</span> · submitted {formatDateTime(rider.submitted_at)} · reviewed{' '}
          {formatDateTime(rider.reviewed_at)}
        </p>
        {rider.rejection_reason ? <p className="muted">Reason given: {rider.rejection_reason}</p> : null}
      </div>

      <KycPhotos riderId={id} />

      {isSelf ? (
        <p className="muted">This is your own rider account: another admin must review it.</p>
      ) : (
        <div className="card">
          <h2>KYC decision</h2>
          <ConfirmForm action={reviewKyc} submitLabel="Approve" confirmation={confirmKycDecision('approved', name)}>
            <input type="hidden" name="riderId" value={id} />
            <input type="hidden" name="decision" value="approved" />
          </ConfirmForm>
          <p />
          <ConfirmForm action={reviewKyc} submitLabel="Reject" danger confirmation={confirmKycDecision('rejected', name)}>
            <input type="hidden" name="riderId" value={id} />
            <input type="hidden" name="decision" value="rejected" />
            <label>
              Reason the rider will see
              <input name="reason" required maxLength={300} placeholder="Your ID photo is blurry…" />
            </label>
          </ConfirmForm>
        </div>
      )}

      <div className="card">
        <h2>Bank accounts</h2>
        <p className="muted">Numbers are masked. Use the Bank accounts page to reveal one (logged) or decide.</p>
        <ul>
          {(banks ?? []).map((b) => (
            <li key={b.id}>
              {b.bank_name} {b.account_masked} · {b.account_name} · <span className="badge">{b.status}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h2>Roles</h2>
        {(roles ?? []).map((r) =>
          r.role === 'admin' ? null : (
            <div key={r.role} style={{ marginBottom: 8 }}>
              {r.role}: <span className="badge">{r.status}</span> {r.suspended_reason ? `(${r.suspended_reason})` : ''}
              {isSelf ? null : (
                <ConfirmForm
                  action={setRoleStatus}
                  submitLabel={r.status === 'active' ? 'Suspend' : 'Reactivate'}
                  danger={r.status === 'active'}
                  confirmation={confirmRoleChange({ name, role: r.role, to: r.status === 'active' ? 'suspended' : 'active' })}
                >
                  <input type="hidden" name="userId" value={id} />
                  <input type="hidden" name="role" value={r.role} />
                  <input type="hidden" name="to" value={r.status === 'active' ? 'suspended' : 'active'} />
                  {r.status === 'active' ? <input name="reason" placeholder="Reason" maxLength={200} /> : null}
                </ConfirmForm>
              )}
            </div>
          ),
        )}
      </div>
    </>
  );
}
