import { ConfirmForm } from '@/components/ConfirmForm';
import { requireAdmin } from '@/lib/guard';
import { rangesByColumn, SETTING_LABELS } from '@/lib/settings';

import { saveServiceArea, saveSetting } from './actions';
import { CompanyAccountForm } from './company';

export default async function Settings() {
  const { supabase } = await requireAdmin();
  const [{ data: settings }, { data: checks }, { data: areas }, { data: company }] = await Promise.all([
    supabase.from('app_settings').select('*').eq('id', 1).maybeSingle(),
    supabase.rpc('dash_settings_checks'),
    supabase.from('service_areas').select('*').order('created_at'),
    supabase.from('company_payment_account').select('bank_name, account_number, account_name, updated_at').maybeSingle(),
  ]);
  const ranges = rangesByColumn((checks ?? []).map((c) => c.definition));
  const entries = Object.entries(settings ?? {}).filter(([k]) => k !== 'id' && k !== 'updated_at');

  return (
    <>
      <h1>Settings</h1>
      <p className="muted">Changes take effect at once for everyone and are recorded in the audit log under your name.</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Setting</th><th>Allowed</th><th>Current and change</th></tr>
          </thead>
          <tbody>
            {entries.map(([key, value]) => {
              const r = ranges[key];
              return (
                <tr key={key}>
                  <td>
                    {SETTING_LABELS[key] ?? key}
                    <div className="muted"><code>{key}</code></div>
                  </td>
                  <td>{typeof value === 'boolean' ? 'on / off' : r ? `${r.min} to ${r.max ?? 'no limit'}` : '—'}</td>
                  <td>
                    <ConfirmForm
                      action={saveSetting}
                      submitLabel="Save"
                      confirmation={{ title: `Change ${SETTING_LABELS[key] ?? key}`, lines: [`Currently ${String(value)}. The new value applies at once for everyone.`] }}
                    >
                      <input type="hidden" name="key" value={key} />
                      {typeof value === 'boolean' ? (
                        <select name="value" defaultValue={String(value)}>
                          <option value="true">on</option>
                          <option value="false">off</option>
                        </select>
                      ) : (
                        <input name="value" defaultValue={String(value)} inputMode="numeric" min={r?.min} max={r?.max ?? undefined} />
                      )}
                    </ConfirmForm>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2>Service areas</h2>
      {(areas ?? []).map((a) => (
        <div key={a.id} className="card">
          <ConfirmForm action={saveServiceArea} submitLabel="Save area" confirmation={{ title: `Change the service area ${a.name}`, lines: ['Quotes outside active areas are refused.'] }}>
            <input type="hidden" name="id" value={a.id} />
            <label>Name<input name="name" defaultValue={a.name} required /></label>
            <label>Centre latitude<input name="lat" defaultValue={a.center_lat} required /></label>
            <label>Centre longitude<input name="lng" defaultValue={a.center_lng} required /></label>
            <label>Radius (m)<input name="radius" defaultValue={a.radius_m} required /></label>
            <label><span><input type="checkbox" name="active" defaultChecked={a.active} /> Active</span></label>
          </ConfirmForm>
        </div>
      ))}

      <h2>Company payment account</h2>
      <div className="card">
        <p>
          {company?.bank_name ?? 'Not set'} {company?.account_number ? `••••${company.account_number.slice(-4)}` : ''} ·{' '}
          {company?.account_name ?? ''}
        </p>
        <p className="muted">Riders pay their commission into this account. Every change is logged.</p>
        <CompanyAccountForm />
      </div>
    </>
  );
}
