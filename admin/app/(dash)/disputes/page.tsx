import { formatDateTime } from '@/lib/format';
import { requireAdmin } from '@/lib/guard';

import { ResolveDispute } from './resolve';

export default async function Disputes() {
  const { supabase, admin } = await requireAdmin();
  const { data, error } = await supabase
    .from('order_payment_disputes')
    .select('id, order_id, raised_as, reason, details, opened_by_admin, created_at, orders(payment_reference, status, payment_status, customer_id, rider_id)')
    .eq('status', 'open')
    .order('created_at');
  return (
    <>
      <h1>Open disputes</h1>
      <p className="muted">Check the rider's bank statement or the customer's transfer receipt with the bank before deciding.</p>
      {error ? <p className="error">Could not load disputes.</p> : null}
      {(data ?? []).map((d) => {
        const o = Array.isArray(d.orders) ? d.orders[0] : d.orders;
        const ref = o?.payment_reference ?? d.order_id.slice(0, 8);
        const own = o && (o.customer_id === admin.id || o.rider_id === admin.id);
        return (
          <div key={d.id} className="card">
            <p>
              <a href={`/orders/${d.order_id}`}>{ref}</a> · raised by the {d.raised_as} · {d.reason} · {formatDateTime(d.created_at)}
              {d.opened_by_admin ? ` · opened by ${d.opened_by_admin}` : ''}
            </p>
            <p className="muted">
              Order {o?.status} · payment {o?.payment_status}
              {d.details ? ` · "${d.details}"` : ''}
            </p>
            {own ? <p className="muted">Your own order: another admin must decide.</p> : <ResolveDispute disputeId={d.id} reference={ref} />}
          </div>
        );
      })}
      {(data ?? []).length === 0 && !error ? <p className="muted">No open disputes.</p> : null}
    </>
  );
}
