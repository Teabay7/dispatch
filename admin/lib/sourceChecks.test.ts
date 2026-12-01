/// <reference types="node" />
// Source checks for the dashboard: rules that are easiest to break by accident.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const ROOT = new URL('..', import.meta.url).pathname;

function files(): { rel: string; text: string }[] {
  const out: { rel: string; text: string }[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (['node_modules', '.next'].includes(name)) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|mjs|js)$/.test(name) && !/\.test\.ts$/.test(name)) out.push({ rel: p.slice(ROOT.length), text: readFileSync(p, 'utf8') });
    }
  };
  walk(ROOT);
  return out;
}

const SRC = files();
const ENV_EXAMPLE = readFileSync(join(ROOT, '.env.example'), 'utf8');

test('no service-role key anywhere in the dashboard', () => {
  for (const f of [...SRC, { rel: '.env.example', text: ENV_EXAMPLE }]) {
    assert.doesNotMatch(f.text, /service_role|SERVICE_ROLE/i, f.rel);
  }
});

test('only the Supabase URL and anon key are public (NEXT_PUBLIC_)', () => {
  const allowed = new Set(['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']);
  for (const f of [...SRC, { rel: '.env.example', text: ENV_EXAMPLE }]) {
    for (const m of f.text.match(/NEXT_PUBLIC_[A-Z_]+/g) ?? []) assert.ok(allowed.has(m), `${f.rel}: ${m}`);
  }
});

test('DASHBOARD_BOOTSTRAP is server-only and ignored by production builds', () => {
  for (const f of [...SRC, { rel: '.env.example', text: ENV_EXAMPLE }]) {
    assert.doesNotMatch(f.text, /NEXT_PUBLIC_DASHBOARD_BOOTSTRAP/, f.rel);
  }
  const readers = SRC.filter((f) => /process\.env\.DASHBOARD_BOOTSTRAP/.test(f.text)).map((f) => f.rel);
  assert.deepEqual(readers, ['lib/env.ts'], 'only lib/env.ts reads it');
  assert.match(readFileSync(join(ROOT, 'lib/env.ts'), 'utf8'), /bootstrapEnabled\(\{ NODE_ENV: process\.env\.NODE_ENV/);
  assert.match(readFileSync(join(ROOT, 'lib/security.ts'), 'utf8'), /env\.NODE_ENV === 'development' && env\.DASHBOARD_BOOTSTRAP === '1'/);
});

test('no browser Supabase client; client components never import server code', () => {
  for (const f of SRC) {
    assert.doesNotMatch(f.text, /createBrowserClient|createClient\(/, f.rel);
    if (/^['"]use client['"]/.test(f.text)) {
      assert.doesNotMatch(f.text, /from '@\/lib\/(env|guard|supabaseServer|actions)'/, `${f.rel} imports server code`);
    }
  }
});

test('nothing is logged (no photos, numbers, tokens or codes can leak to logs)', () => {
  for (const f of SRC) assert.doesNotMatch(f.text, /console\.(log|info|warn|error|debug)/, f.rel);
});

test('every dashboard server action goes through run() (origin + admin check)', () => {
  for (const f of SRC.filter((x) => x.rel.startsWith('app/(dash)/') && /^'use server'/.test(x.text))) {
    const fns = f.text.split(/\nexport async function /).slice(1);
    assert.ok(fns.length > 0, f.rel);
    for (const body of fns) {
      const name = body.slice(0, body.indexOf('('));
      const end = body.indexOf('\n}\n');
      assert.match(body.slice(0, end), /\brun\(/, `${f.rel}: ${name} must use run()`);
    }
  }
  const actions = readFileSync(join(ROOT, 'lib/actions.ts'), 'utf8');
  assert.match(actions, /await guardAction\(\)/);
  const guard = readFileSync(join(ROOT, 'lib/guard.ts'), 'utf8');
  assert.match(guard, /isAllowedOrigin\(h\.get\('origin'\), env\.origin\)/);
});

test('every sign-in action checks the origin first', () => {
  const login = readFileSync(join(ROOT, 'app/login/actions.ts'), 'utf8');
  for (const body of login.split(/\nexport async function /).slice(1)) {
    const name = body.slice(0, body.indexOf('('));
    if (name === 'hasPendingPhone') continue; // reads a cookie for the page; no action
    assert.match(body.slice(0, 400), /await assertOrigin\(\);/, name);
  }
});

test('the code and phone steps are padded to the minimum time', () => {
  const login = readFileSync(join(ROOT, 'app/login/actions.ts'), 'utf8');
  for (const name of ['requestCode', 'verifyCode']) {
    const body = login.split(`export async function ${name}`)[1].split('\nexport async function')[0];
    assert.match(body, /const started = Date\.now\(\);/, name);
    assert.match(body, /await padFrom\(started\);/, name);
  }
});

test('every cookie the dashboard sets uses the safe options', () => {
  for (const f of SRC) {
    // request.cookies.set only updates the incoming request inside the proxy; it never
    // reaches the browser. Every cookie sent to the browser must carry COOKIE_OPTIONS.
    for (const m of f.text.matchAll(/(\w+)\.cookies\.set\(|(store)\.set\(/g)) {
      if (m[1] === 'request') continue;
      const call = f.text.slice(m.index, f.text.indexOf(';', m.index));
      assert.match(call, /COOKIE_OPTIONS/, `${f.rel}: ${call.slice(0, 80)}`);
    }
  }
});

test('"recorded by" never comes from the browser, and only dash_ functions are called', () => {
  const older = /rpc\('(approve_rider_bank_account|reject_rider_bank_account|revoke_rider_bank_account|record_commission_payment|reverse_commission_entry|resolve_payment_dispute|admin_confirm_payment|admin_complete_delivery|admin_mark_arrived_at_dropoff|admin_cancel_order|admin_open_payment_dispute|resolve_review_flag|set_company_payment_account)'/;
  for (const f of SRC) {
    assert.doesNotMatch(f.text, /recorded_?by['"]?\s*[:=]|name="recordedBy"|p_recorded_by|p_changed_by/i, f.rel);
    assert.doesNotMatch(f.text, older, f.rel);
  }
});
