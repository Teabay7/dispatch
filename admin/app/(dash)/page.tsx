import { requireAdmin } from '@/lib/guard';

const CARDS = [
  ['riders_awaiting_kyc', 'Riders awaiting KYC', '/riders?status=pending'],
  ['bank_accounts_pending', 'Bank accounts to approve', '/bank-accounts'],
  ['disputes_open', 'Open disputes', '/disputes'],
  ['review_flags_open', 'Open review flags', '/flags'],
  ['riders_commission_due', 'Riders with commission due', '/commission'],
  ['delivered_unpaid', 'Delivered but unpaid', '/orders?status=delivered&unpaid=1'],
  ['orders_stuck_searching', 'Orders stuck searching', '/orders?status=rider_requested'],
  ['jobs_running_long', 'Jobs running over 3 hours', '/orders?status=picked_up'],
] as const;

export default async function Overview() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc('dash_overview');
  const counts = data?.[0];
  return (
    <>
      <h1>Needs attention</h1>
      <p className="muted">Highlighted cards have items waiting. Each card opens the filtered list.</p>
      {error ? <p className="error">Could not load the counts.</p> : null}
      <div className="grid">
        {CARDS.map(([key, label, href]) => {
          const count = counts ? counts[key] : null;
          const attention = typeof count === 'number' && count > 0;
          return (
            <a key={key} href={href} className={attention ? 'card stat-card attention' : 'card stat-card'}>
              <div className="stat">{count ?? '—'}</div>
              <div>{label}</div>
            </a>
          );
        })}
      </div>
    </>
  );
}
