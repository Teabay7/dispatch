import { formatDateTime } from '@/lib/format';
import { requireAdmin } from '@/lib/guard';

export default async function Audit({ searchParams }: { searchParams: Promise<{ action?: string; admin?: string }> }) {
  const { action, admin: adminFilter } = await searchParams;
  const { supabase } = await requireAdmin();
  let q = supabase.from('admin_audit_log').select('id, at, admin_id, action, target_type, target_id, details').order('id', { ascending: false }).limit(200);
  if (action && /^[a-z_]+$/.test(action)) q = q.eq('action', action);
  if (adminFilter && /^[0-9a-f-]{36}$/.test(adminFilter)) q = q.eq('admin_id', adminFilter);
  const { data, error } = await q;
  const ids = [...new Set((data ?? []).map((r) => r.admin_id))];
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  const who = (id: string) => `${people?.find((p) => p.id === id)?.full_name ?? 'Admin'} (${id.slice(0, 4)})`;
  return (
    <>
      <h1>Audit log</h1>
      <p className="muted">Every dashboard action and every view of a KYC photo or bank account number. Read-only: nobody can change it.</p>
      <form className="filters">
        <input name="action" placeholder="action, e.g. view_bank_account" defaultValue={action ?? ''} />
        <button className="secondary">Filter</button>
        {action || adminFilter ? <a href="/audit">Clear</a> : null}
      </form>
      {error ? <p className="error">Could not load the audit log.</p> : null}
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>When</th><th>Admin</th><th>Action</th><th>On</th><th>Details</th></tr>
          </thead>
          <tbody>
            {(data ?? []).map((r) => (
              <tr key={r.id}>
                <td>{formatDateTime(r.at)}</td>
                <td><a href={`/audit?admin=${r.admin_id}`}>{who(r.admin_id)}</a></td>
                <td>{r.action}</td>
                <td>{r.target_type} {r.target_id ? <code>{r.target_id.slice(0, 8)}</code> : ''}</td>
                <td><code>{JSON.stringify(r.details)}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
