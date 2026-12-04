import { ConfirmForm } from '@/components/ConfirmForm';
import { confirmOrderAction } from '@/lib/confirm';
import { formatDateTime, maskPhone } from '@/lib/format';
import { requireAdmin } from '@/lib/guard';
import { formatNaira } from '@/lib/money';

import { cancelOrder, completeDelivery, confirmPayment, markArrived, openDispute } from '../actions';
import { Badge } from '@/components/Badge';

const ACTIVE = ['created', 'rider_requested', 'accepted', 'picked_up', 'no_rider_found'];

export default async function Order({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, admin } = await requireAdmin();
  const { data: o } = await supabase.from('orders').select('*').eq('id', id).maybeSingle();
  if (!o) return <p className="error">Order not found.</p>;
  const [events, offers, cancels, disputes, actions, contact, people] = await Promise.all([
    supabase.from('order_events').select('status, created_at').eq('order_id', id).order('created_at'),
    supabase.from('dispatch_offers').select('round_no, attempt_no, rider_id, distance_to_pickup_m, status, offered_at').eq('order_id', id).order('offered_at'),
    supabase.from('cancellation_events').select('role, stage, counted, reason, recorded_by, created_at').eq('order_id', id),
    supabase.from('order_payment_disputes').select('id, raised_as, reason, status, outcome, resolved_by, created_at').eq('order_id', id),
    supabase.from('order_admin_actions').select('action, note, recorded_by, created_at').eq('order_id', id),
    supabase.from('order_contacts').select('receiver_name, receiver_phone').eq('order_id', id).maybeSingle(),
    supabase.from('profiles').select('id, full_name, phone').in('id', [o.customer_id, o.rider_id].filter((x): x is string => !!x)),
  ]);
  const name = (uid: string | null) => people.data?.find((p) => p.id === uid)?.full_name ?? '—';
  const phone = (uid: string | null) => maskPhone(people.data?.find((p) => p.id === uid)?.phone);
  const ref = o.payment_reference ?? id.slice(0, 8);
  const own = admin.id === o.customer_id || admin.id === o.rider_id;

  return (
    <>
      <h1>Order {ref}</h1>
      <div className="card">
        <p>
          <Badge value={o.status} /> · payment <Badge value={o.payment_status} /> · {formatNaira(o.price_kobo)} ·
          commission {formatNaira(o.commission_kobo)}
        </p>
        <p>From {o.pickup_address}<br />To {o.dropoff_address}</p>
        <p className="muted">
          Customer {name(o.customer_id)} ({phone(o.customer_id)}) · Rider{' '}
          {o.rider_id ? <a href={`/riders/${o.rider_id}`}>{name(o.rider_id)}</a> : '—'} ({phone(o.rider_id)}) · Receiver{' '}
          {contact.data?.receiver_name ?? '—'} ({maskPhone(contact.data?.receiver_phone)})
        </p>
        <p className="muted">
          Created {formatDateTime(o.created_at)} · accepted {formatDateTime(o.accepted_at)} · picked up {formatDateTime(o.picked_up_at)} ·
          at drop-off {formatDateTime(o.arrived_dropoff_at)} · customer says paid {formatDateTime(o.customer_reported_paid_at)} · paid{' '}
          {formatDateTime(o.payment_confirmed_at)} {o.payment_confirmed_by ? `(by ${o.payment_confirmed_by})` : ''} · delivered{' '}
          {formatDateTime(o.delivered_at)}
        </p>
      </div>

      {own ? (
        <p className="muted">You are the customer or rider on this order: another admin must act on it.</p>
      ) : (
        <div className="card">
          <h2>Admin actions</h2>
          {o.status === 'picked_up' && !o.arrived_dropoff_at ? (
            <ConfirmForm action={markArrived} submitLabel="Mark arrived at drop-off" confirmation={confirmOrderAction('arrived_dropoff', { reference: ref, priceKobo: o.price_kobo })}>
              <input type="hidden" name="orderId" value={id} />
              <input name="note" required maxLength={500} placeholder="Why (e.g. rider's GPS is broken, confirmed by phone)" />
            </ConfirmForm>
          ) : null}
          {o.payment_status !== 'paid' && o.rider_id ? (
            <ConfirmForm action={confirmPayment} submitLabel="Confirm payment" danger confirmation={confirmOrderAction('confirm_payment', { reference: ref, priceKobo: o.price_kobo })}>
              <input type="hidden" name="orderId" value={id} />
              <input name="note" required maxLength={500} placeholder="What you checked" />
            </ConfirmForm>
          ) : null}
          {o.status === 'picked_up' && o.payment_status === 'paid' ? (
            <ConfirmForm action={completeDelivery} submitLabel="Complete delivery" danger confirmation={confirmOrderAction('complete_delivery', { reference: ref, priceKobo: o.price_kobo })}>
              <input type="hidden" name="orderId" value={id} />
              <input name="note" required maxLength={500} placeholder="Why (e.g. PIN locked, receiver confirmed by phone)" />
            </ConfirmForm>
          ) : null}
          {ACTIVE.includes(o.status) ? (
            <ConfirmForm action={cancelOrder} submitLabel="Cancel order" danger confirmation={confirmOrderAction('cancel', { reference: ref, priceKobo: o.price_kobo })}>
              <input type="hidden" name="orderId" value={id} />
              <select name="onBehalfOf" defaultValue="customer">
                <option value="customer">For the customer</option>
                <option value="rider">For the rider</option>
              </select>
              <input name="reason" required maxLength={300} placeholder="Reason" />
            </ConfirmForm>
          ) : null}
          <h2>Open a payment dispute for someone</h2>
          <ConfirmForm action={openDispute} submitLabel="Open dispute">
            <input type="hidden" name="orderId" value={id} />
            <select name="raisedAs" defaultValue="customer">
              <option value="customer">For the customer</option>
              <option value="rider">For the rider</option>
            </select>
            <select name="reason" defaultValue="paid_not_confirmed">
              <option value="paid_not_confirmed">Paid, not confirmed</option>
              <option value="payment_not_received">Payment not received</option>
              <option value="wrong_amount">Wrong amount</option>
              <option value="other">Other</option>
            </select>
            <input name="details" maxLength={500} placeholder="Details (no phone or account numbers)" />
          </ConfirmForm>
        </div>
      )}

      <h2>Timeline</h2>
      <ul>{(events.data ?? []).map((e, i) => <li key={i}>{formatDateTime(e.created_at)} · {e.status}</li>)}</ul>
      <h2>Offers</h2>
      <ul>
        {(offers.data ?? []).map((f, i) => (
          <li key={i}>
            Round {f.round_no}.{f.attempt_no} · {formatDateTime(f.offered_at)} · {Math.round(f.distance_to_pickup_m)} m to pickup · {f.status}
          </li>
        ))}
      </ul>
      <h2>Cancellations</h2>
      <ul>
        {(cancels.data ?? []).map((c, i) => (
          <li key={i}>{formatDateTime(c.created_at)} · {c.role} · {c.stage} · {c.counted ? 'counted' : 'not counted'} · {c.reason ?? ''} {c.recorded_by ? `· ${c.recorded_by}` : ''}</li>
        ))}
      </ul>
      <h2>Disputes</h2>
      <ul>
        {(disputes.data ?? []).map((d) => (
          <li key={d.id}>{formatDateTime(d.created_at)} · {d.raised_as} · {d.reason} · {d.status} {d.outcome ? `(${d.outcome}, ${d.resolved_by})` : ''}</li>
        ))}
      </ul>
      <h2>Admin actions</h2>
      <ul>
        {(actions.data ?? []).map((a, i) => (
          <li key={i}>{formatDateTime(a.created_at)} · {a.action} · {a.recorded_by} · {a.note}</li>
        ))}
      </ul>
    </>
  );
}
