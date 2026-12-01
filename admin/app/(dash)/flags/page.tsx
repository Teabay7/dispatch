import { ConfirmForm } from '@/components/ConfirmForm';
import { formatDateTime } from '@/lib/format';
import { requireAdmin } from '@/lib/guard';

import { resolveFlag } from './actions';

export default async function Flags() {
  const { supabase, admin } = await requireAdmin();
  const { data, error } = await supabase
    .from('admin_review_flags')
    .select('id, user_id, role, reason, created_at')
    .is('resolved_at', null)
    .order('created_at');
  const ids = (data ?? []).map((f) => f.user_id);
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
  return (
    <>
      <h1>Review flags</h1>
      <p className="muted">To suspend someone, open their rider page (or ask for a customer suspension) after reviewing.</p>
      {error ? <p className="error">Could not load flags.</p> : null}
      {(data ?? []).map((f) => (
        <div key={f.id} className="card">
          <p>
            {people?.find((p) => p.id === f.user_id)?.full_name ?? 'User'} as {f.role} · {f.reason} · {formatDateTime(f.created_at)}
            {f.role === 'rider' ? <> · <a href={`/riders/${f.user_id}`}>rider page</a></> : null}
          </p>
          {f.user_id === admin.id ? (
            <p className="muted">A flag about you: another admin must resolve it.</p>
          ) : (
            <ConfirmForm action={resolveFlag} submitLabel="Resolve">
              <input type="hidden" name="flagId" value={f.id} />
              <input name="note" required maxLength={300} placeholder="What you decided and why" />
            </ConfirmForm>
          )}
        </div>
      ))}
      {(data ?? []).length === 0 && !error ? <p className="muted">No open flags.</p> : null}
    </>
  );
}
