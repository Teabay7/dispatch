import { requireAdmin } from '@/lib/guard';
import { formatDateTime } from '@/lib/format';
import { Badge } from '@/components/Badge';

const STATUSES = ['pending', 'approved', 'rejected'] as const;

export default async function Riders({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const { status, q } = await searchParams;
  const { supabase } = await requireAdmin();
  let query = supabase
    .from('rider_details')
    .select('user_id, full_name, plate_number, kyc_status, submitted_at, is_online')
    .order('submitted_at', { ascending: false, nullsFirst: false })
    .limit(200);
  if (status && (STATUSES as readonly string[]).includes(status)) query = query.eq('kyc_status', status as (typeof STATUSES)[number]);
  if (q) query = query.or(`full_name.ilike.%${q.replace(/[%,()]/g, '')}%,plate_number.ilike.%${q.replace(/[%,()]/g, '')}%`);
  const { data, error } = await query;
  return (
    <>
      <h1>Riders</h1>
      <form className="filters">
        <select name="status" defaultValue={status ?? ''}>
          <option value="">All</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <input name="q" placeholder="Name or plate" defaultValue={q ?? ''} />
        <button className="secondary">Filter</button>
      </form>
      {error ? <p className="error">Could not load riders.</p> : null}
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Plate</th><th>KYC</th><th>Submitted</th><th>Online</th></tr>
          </thead>
          <tbody>
            {(data ?? []).map((r) => (
              <tr key={r.user_id}>
                <td><a href={`/riders/${r.user_id}`}>{r.full_name ?? '—'}</a></td>
                <td>{r.plate_number}</td>
                <td><Badge value={r.kyc_status} /></td>
                <td>{formatDateTime(r.submitted_at)}</td>
                <td>{r.is_online ? 'Yes' : 'No'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
