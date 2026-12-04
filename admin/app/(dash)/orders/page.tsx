import { formatNaira } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { requireAdmin } from '@/lib/guard';
import { Badge } from '@/components/Badge';

const STATUSES = [
  'created', 'rider_requested', 'accepted', 'picked_up', 'delivered', 'completed',
  'cancelled_by_customer', 'cancelled_by_rider', 'no_rider_found', 'payment_failed',
] as const;
type Status = (typeof STATUSES)[number];

export default async function Orders({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; ref?: string; unpaid?: string; from?: string }>;
}) {
  const { status, ref, unpaid, from } = await searchParams;
  const { supabase } = await requireAdmin();
  let q = supabase
    .from('orders')
    .select('id, payment_reference, status, payment_status, price_kobo, created_at, pickup_address, dropoff_address')
    .order('created_at', { ascending: false })
    .limit(100);
  if (status && (STATUSES as readonly string[]).includes(status)) q = q.eq('status', status as Status);
  if (unpaid) q = q.neq('payment_status', 'paid');
  if (ref && /^DSP-[0-9A-F]{6}$/i.test(ref.trim())) q = q.eq('payment_reference', ref.trim().toUpperCase());
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) q = q.gte('created_at', `${from}T00:00:00+01:00`);
  const { data, error } = await q;
  return (
    <>
      <h1>Orders</h1>
      <form className="filters">
        <select name="status" defaultValue={status ?? ''}>
          <option value="">Any status</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <input name="ref" placeholder="DSP-XXXXXX" defaultValue={ref ?? ''} />
        <label>
          From
          <input type="date" name="from" defaultValue={from ?? ''} />
        </label>
        <label>
          <span>
            <input type="checkbox" name="unpaid" value="1" defaultChecked={!!unpaid} /> Not paid
          </span>
        </label>
        <button className="secondary">Filter</button>
      </form>
      {error ? <p className="error">Could not load orders.</p> : null}
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Reference</th><th>Created</th><th>Status</th><th>Payment</th><th>Price</th><th>To</th></tr>
          </thead>
          <tbody>
            {(data ?? []).map((o) => (
              <tr key={o.id}>
                <td><a href={`/orders/${o.id}`}>{o.payment_reference}</a></td>
                <td>{formatDateTime(o.created_at)}</td>
                <td><Badge value={o.status} /></td>
                <td>{o.payment_status}</td>
                <td>{formatNaira(o.price_kobo)}</td>
                <td>{o.dropoff_address}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
