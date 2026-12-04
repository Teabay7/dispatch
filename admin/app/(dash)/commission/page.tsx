import { ConfirmForm } from '@/components/ConfirmForm';
import { confirmReverseEntry } from '@/lib/confirm';
import { formatDateTime } from '@/lib/format';
import { requireAdmin } from '@/lib/guard';
import { formatNaira } from '@/lib/money';

import { reverseEntry } from './actions';
import { RecordPayment } from './record';
import { Badge } from '@/components/Badge';

export default async function Commission({ searchParams }: { searchParams: Promise<{ rider?: string; ref?: string }> }) {
  const { rider, ref } = await searchParams;
  const { supabase, admin } = await requireAdmin();
  const { data: owed, error } = await supabase.rpc('dash_commission_owed');

  let lookup: { rider_id: string; cycle_no: number; status: string } | null = null;
  if (ref) {
    const { data } = await supabase
      .from('commission_cycles')
      .select('rider_id, cycle_no, status')
      .eq('reference_code', ref.trim().toUpperCase())
      .maybeSingle();
    lookup = data;
  }
  const selected = rider ?? lookup?.rider_id;
  const row = (owed ?? []).find((r) => r.rider_id === selected);
  const { data: entries } = selected
    ? await supabase
        .from('commission_entries')
        .select('id, entry_no, type, amount_kobo, order_id, bank_reference, reverses_entry_id, recorded_by, note, balance_after_kobo, created_at')
        .eq('rider_id', selected)
        .order('entry_no', { ascending: false })
        .limit(50)
    : { data: null };
  const reversed = new Set((entries ?? []).map((e) => e.reverses_entry_id).filter(Boolean));

  return (
    <>
      <h1>Commission</h1>
      <form className="filters">
        <input name="ref" placeholder="Reference code" defaultValue={ref ?? ''} />
        <button className="secondary">Look up</button>
        {ref && !lookup ? <span className="error">No cycle with that reference.</span> : null}
      </form>
      {error ? <p className="error">Could not load commission.</p> : null}
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Rider</th><th>Owes</th><th>Cycle</th><th>Trips</th><th>Reference</th></tr>
          </thead>
          <tbody>
            {(owed ?? []).map((r) => (
              <tr key={r.rider_id}>
                <td><a href={`/commission?rider=${r.rider_id}`}>{r.full_name}</a> ({r.plate_number})</td>
                <td>{formatNaira(r.balance_kobo)}</td>
                <td><Badge value={r.cycle_status ?? '—'} /></td>
                <td>{r.trip_count ?? 0}/{r.trips_required ?? '—'}</td>
                <td><code>{r.reference_code}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected ? (
        <div className="card">
          <h2>{row?.full_name ?? 'Rider'}: owes {formatNaira(row?.balance_kobo ?? 0)}</h2>
          {selected === admin.id ? (
            <p className="muted">This is your own commission: another admin must record it.</p>
          ) : row?.reference_code ? (
            <RecordPayment riderName={row.full_name ?? 'Rider'} referenceCode={row.reference_code} owedKobo={row.balance_kobo} />
          ) : null}
          <h2>Ledger (newest first)</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>#</th><th>When</th><th>Type</th><th>Amount</th><th>Balance after</th><th>Recorded by</th><th></th></tr>
              </thead>
              <tbody>
                {(entries ?? []).map((e) => (
                  <tr key={e.id}>
                    <td>{e.entry_no}</td>
                    <td>{formatDateTime(e.created_at)}</td>
                    <td>{e.type}{e.bank_reference ? ` · ${e.bank_reference}` : ''}</td>
                    <td>{formatNaira(e.amount_kobo)}</td>
                    <td>{formatNaira(e.balance_after_kobo)}</td>
                    <td>{e.recorded_by ?? '—'}</td>
                    <td>
                      {e.type !== 'reversal' && !reversed.has(e.id) && selected !== admin.id ? (
                        <ConfirmForm
                          action={reverseEntry}
                          submitLabel="Reverse"
                          danger
                          confirmation={confirmReverseEntry({ riderName: row?.full_name ?? 'the rider', amountKobo: e.amount_kobo, type: e.type })}
                        >
                          <input type="hidden" name="entryId" value={e.id} />
                          <input name="reason" required maxLength={300} placeholder="Reason" />
                        </ConfirmForm>
                      ) : reversed.has(e.id) ? 'reversed' : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </>
  );
}
