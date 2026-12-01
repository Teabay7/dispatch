# Admin dashboard: setup, security and operations

The dashboard (`admin/`, a Next.js app) replaces the SQL Editor for day-to-day admin
work. It calls the database as the **signed-in admin**: there is no service-role key in
it, in its hosting, or in the browser. The SQL Editor keeps working as before, for
emergencies and for the steps below.

**Pages:**
- **Overview:** counts needing attention.
- **Riders:** KYC decisions, photos (logged), suspending a role.
- **Bank accounts:** masked numbers, reveal (logged), approve, reject, revoke.
- **Orders:** filters, the order page, stuck-order actions.
- **Disputes, Commission, Review flags.**
- **Settings:** settings, service areas, the company account.
- **Audit log.**

---

## 1. How it is protected

- **Two steps to sign in:** an SMS code, then a 6-digit code from an authenticator app
  (TOTP).
  - The database itself requires the second step for every admin power: `is_admin()`
    needs `aal2`. A stolen SIM alone gives no admin access, in the dashboard or
    through the API.
  - Only accounts with an active `admin` role get past the SMS code.
- **No hints for strangers:** the phone step always takes at least 1.5 seconds and
  shows the same message ("If this number belongs to a Dispatch admin…"). Codes are
  sent only to active admins, so neither the message nor the timing reveals which
  numbers are admins.
- **Sign-in limits** (database, per 15 minutes):
  - 20 attempts per network;
  - 5 code requests and 5 wrong codes per admin per network;
  - 15 of each per admin from anywhere.

  A stranger can only lock their own network out, not the admin. See §6 to unlock.
- **Sessions:**
  - sign out after **30 minutes idle**, and after **12 hours** at most;
  - **Sign out** ends this device; **Sign out everywhere** ends all of that admin's
    sessions;
  - cookies are httpOnly, Secure and SameSite=Strict;
  - actions must come from the dashboard's own address (the Origin check).
- **Identity:** every action is recorded with the admin's identity from their login,
  as "Name (admin a1b2)". There is no "recorded by" box.
- **No acting on yourself:** an admin can't decide their own KYC, bank account, order,
  commission or review flag. The database refuses it.
- **Sensitive data:**
  - **KYC photos** open only on request, through a 2-minute grant for that admin and
    rider, as 60-second links.
  - **Bank account numbers** are masked; revealing one shows it for 30 seconds.
  - Both views are recorded in the audit log.
  - The dashboard never logs photos, account numbers, phone numbers, tokens or codes.
- **The audit log is append-only:** nobody can change or delete it, not even the SQL
  Editor.
- **Dangerous actions show exactly what will happen** first. Money actions, cancels,
  revokes and dispute decisions also ask you to type the amount, the reference or a
  word.

---

## 2. First-time setup (in this order)

The authenticator must be set up **before** the migration
`20261204100000_admin_dashboard.sql` is pushed. From that moment, an admin without
one has no admin powers anywhere (the SQL Editor is unaffected).

### 2.1 Who will be affected (read-only, hosted SQL Editor)

```sql
SELECT p.id AS user_id, p.full_name, right(p.phone, 4) AS phone_last4, r.status AS admin_role_status, r.created_at,
       (SELECT count(*) FROM auth.mfa_factors f
         WHERE f.user_id = p.id AND f.factor_type = 'totp' AND f.status = 'verified') AS verified_authenticators
FROM public.user_roles r
JOIN public.profiles p ON p.id = r.user_id
WHERE r.role = 'admin'
ORDER BY r.status, p.full_name;
```

Every `active` admin needs `verified_authenticators = 1` before the push.

### 2.2 Supabase settings (dashboard)

1. **Authentication → Multi-Factor (MFA):** **TOTP** enabled (it is by default).
2. **Authentication → Sign In / Providers → Phone → Test phone numbers:** add the test
   admin, for example `2348000000190=<6-digit code>`, and keep the "valid until" date in
   the future. Real admins use their own numbers and get real SMS codes.

### 2.3 Create the first admin

1. **Sign in once in the mobile app** with the admin's number, and enter their name.
   That creates the profile; the name appears in every record they make.
2. **SQL Editor:**
   ```sql
   INSERT INTO public.user_roles (user_id, role)
   SELECT id, 'admin' FROM public.profiles WHERE phone = '2348000000190'
   ON CONFLICT DO NOTHING;
   ```
3. **Give the account an email address** (required before the authenticator works).
   Supabase labels each authenticator with the account's email. Accounts made with a
   phone number have none, and the set-up then fails (Supabase's log says "AccountName
   must be set").
   - Use a **work address the company controls**, one per admin: not a personal or
     shared mailbox.
   - First make sure email sign-in is off: **Authentication → Sign In / Providers →
     Email** disabled. Then the address is only a label: it can't be used to sign in,
     and no email is sent.
   ```sql
   UPDATE auth.users
      SET email = lower('admin1@yourcompany.ng'),
          email_confirmed_at = now()
    WHERE phone = '2348000000190';   -- expect UPDATE 1
   ```
   A "duplicate key" error means another account already uses that address.

### 2.4 Set up the authenticator locally (bootstrap mode)

1. Make the local settings file:
   ```bash
   cd ~/Desktop/projects/dispatch/admin && cp .env.example .env.local
   ```
2. Fill in `admin/.env.local`. It's never committed: `.env.*` is gitignored.
   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the same values as
     the app's `.env`.
   - `DASHBOARD_ORIGIN=http://localhost:3000`
   - `DASHBOARD_SESSION_SECRET` and `DASHBOARD_GATE_KEY`: two different values, each
     made with `openssl rand -base64 48`.
   - `DASHBOARD_BOOTSTRAP=1`. This turns off the sign-in limits, which aren't on hosted
     yet. It works **only** with `npm run dev`: a production build ignores it.
3. Install and start:
   ```bash
   npm ci
   ```
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000/login`, enter the admin's phone number and the code, then
   **Show the QR code**. Scan it with an authenticator app (Google Authenticator,
   Microsoft Authenticator or similar) on a phone only that admin uses. Enter the
   6-digit code. Pages that need the new migration fail until §2.5; that's expected.
5. Run §2.1 again: `verified_authenticators = 1`.

### 2.5 Push the migration

Read-only check first:

```sql
SELECT
  (SELECT max(version) FROM supabase_migrations.schema_migrations)                     AS latest_migration,   -- 20261203100000
  (SELECT count(*) FROM pg_extension WHERE extname IN ('supabase_vault', 'pgcrypto'))  AS vault_and_pgcrypto, -- 2
  (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'
     AND table_name IN ('admin_audit_log', 'admin_kyc_grants', 'admin_signin_attempts')) AS new_tables,       -- 0
  (SELECT count(*) FROM pg_policies
    WHERE policyname IN ('rider_kyc_read_own_or_admin', 'rider_bank_accounts_select_own_or_admin')) AS old_policies, -- 2
  (SELECT count(*) FROM public.user_roles WHERE role = 'admin' AND status = 'active')    AS active_admins,      -- 1 or more
  (SELECT count(*) FROM public.user_roles r WHERE r.role = 'admin' AND r.status = 'active'
     AND NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = r.user_id
                      AND f.factor_type = 'totp' AND f.status = 'verified'))           AS admins_without_authenticator; -- 0
```

If anything differs, stop. Then:

```bash
supabase db push --remote --dry-run
```

It should list only `20261204100000_admin_dashboard.sql`. Then:

```bash
supabase db push --remote
```

**After the push** (read-only):

```sql
SELECT
  (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'
     AND table_name IN ('admin_audit_log', 'admin_kyc_grants', 'admin_signin_attempts'))  AS new_tables,       -- 3
  (SELECT count(*) FROM pg_policies WHERE policyname IN ('rider_kyc_read_own_or_granted', 'rider_bank_accounts_select_own')) AS new_policies, -- 2
  pg_get_functiondef('public.is_admin()'::regprocedure) LIKE '%aal2%'                        AS admin_needs_aal2, -- true
  has_function_privilege('anon', 'public.dash_overview()', 'EXECUTE')                        AS anon_can_use_dashboard; -- false
```

### 2.6 The gate key

The sign-in functions only answer the dashboard server, which proves itself with the
**gate key**.

**Until the Vault secret `dash_gate_key` exists, nobody can sign in to the dashboard**
(it fails closed). The mobile app is not affected.

1. Make the key (32+ random bytes, copied without a line break):
   ```bash
   openssl rand -base64 48 | tr -d '\n' | pbcopy
   ```
2. **Supabase → Vault → Add new secret:** name `dash_gate_key`; paste.
3. **Dashboard host:** the server-only environment variable `DASHBOARD_GATE_KEY`, same
   value. Locally, that's `admin/.env.local`; on Netlify, **Manage → Keys and secrets** (§3.2).
4. Copy any other text, so the key is no longer on your clipboard.
5. Check that the copy in Vault has no line break:
   ```sql
   SELECT length(decrypted_secret) AS length, decrypted_secret ~ '\s' AS has_space
   FROM vault.decrypted_secrets WHERE name = 'dash_gate_key';   -- 64, false
   ```

**Rotate it** (if a host or a laptop may be compromised, or once a year):
1. Make a new key, as above.
2. **Edit** `dash_gate_key` in Vault, and **edit** `DASHBOARD_GATE_KEY` on the host (Netlify: **Manage → Keys and secrets**).
3. Redeploy.

Sign-in is unavailable between the two edits (a few minutes). Admins who are already
signed in are not affected.

**Rotating `DASHBOARD_SESSION_SECRET`** signs every admin out of the dashboard. Do it if
the host may be compromised.

### 2.7 Turn bootstrap mode off

Delete `DASHBOARD_BOOTSTRAP` from `admin/.env.local`, restart `npm run dev`, and sign in
normally. All pages work now.

---

## 3. Hosting on Netlify (free plan)

The dashboard is live at `https://dispatch-solb.netlify.app`. Vercel's free plan is for
non-commercial use only, so Netlify's free plan hosts the pilot.

**Netlify's screens (2026):** Netlify calls projects **Apps**.
- On the team page, scroll to **Apps** and open **dispatch-solb**.
- All settings are behind **Manage** in the top bar:
  - **Manage → Keys and secrets** holds the environment variables;
  - **Manage → Build and deploy** has the tabs Overview, Files, Deploys, Build settings,
    Repository, Hooks and Plugins.
- The search box ("Search or jump to…", ⌘K) mostly finds documentation, not settings.

### 3.1 What lives in the repository: `admin/netlify.toml`

Settings in this file win over the Netlify screens, so a mistyped setting can't break the
build. It sets:
- the build command `npm run build`, and the publish directory `.next`;
- **Netlify's Next.js runtime** (`@netlify/plugin-nextjs`, pinned in
  `admin/package.json`). Without it, Netlify serves plain files and every page is
  Netlify's own "Page not found";
- **production builds only:** `ignore = 'test "$CONTEXT" != "production"'`. Pull-request
  previews and branch deploys are skipped before any code runs. Pull-request code never
  runs with the dashboard's keys, and previews don't spend build credits. Netlify then
  comments "Deploy Preview … canceled" on pull requests: that's the rule working.

In the Netlify screens, only the **base directory** has to be right: `admin`
(**Manage → Build and deploy → Build settings**). If the build log shows
`Detected … "expo"` or runs `expo export`, the base directory is wrong and Netlify is
building the mobile app instead.

### 3.2 Keys and secrets (environment variables)

**Manage → Keys and secrets → Add a key**, one per row. They are never in the repository.
If you change one, redeploy (§3.3): a live site keeps the values it was built with.

| Key | Value | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | the project URL (the app's `EXPO_PUBLIC_SUPABASE_URL`) | no, public by design |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the anon key (the app's `EXPO_PUBLIC_SUPABASE_ANON_KEY`) | no, public by design |
| `DASHBOARD_ORIGIN` | `https://dispatch-solb.netlify.app`, exactly, no slash at the end | no |
| `DASHBOARD_SESSION_SECRET` | new 32+ random bytes, **not** the local one | **yes** |
| `DASHBOARD_GATE_KEY` | the same value as Vault `dash_gate_key` | **yes** |

- **The values must be available to builds and to the running site.** The two
  `NEXT_PUBLIC_` values are copied into the site **when it is built**.
- **Never add `DASHBOARD_BOOTSTRAP`** (production builds ignore it anyway).
- **No `NODE_VERSION` needed:** Netlify's default Node 24 works. CI tests on Node 22.

**Copying values without showing them on screen** (run on the Mac, then paste into
Netlify with Cmd+V):

```bash
cd ~/Desktop/projects/dispatch
grep '^EXPO_PUBLIC_SUPABASE_URL=' .env | cut -d= -f2- | tr -d '\n' | pbcopy        # NEXT_PUBLIC_SUPABASE_URL
grep '^EXPO_PUBLIC_SUPABASE_ANON_KEY=' .env | cut -d= -f2- | tr -d '\n' | pbcopy   # NEXT_PUBLIC_SUPABASE_ANON_KEY
openssl rand -base64 48 | tr -d '\n' | pbcopy                                     # DASHBOARD_SESSION_SECRET
grep '^DASHBOARD_GATE_KEY=' admin/.env.local | cut -d= -f2- | tr -d '\n' | pbcopy  # DASHBOARD_GATE_KEY
```

Run one line, paste, then the next. Afterwards copy any other text to clear the
clipboard.

### 3.3 Deploying

- **Every merge to `main` deploys automatically.** Nothing else deploys.
- **To redeploy by hand** (after changing a key): **Manage → Build and deploy → Deploys**,
  use the deploy's **⋯** menu or the trigger-deploy option, and clear the cache when
  offered.
- **A good build log** shows `Current directory … /admin`, `Detected … "next"`, the route
  list (`/`, `/login`, `/orders` …), the Next.js runtime step, and ends with
  **Published**.
- **Build credits:** the free plan spends credits on every build, shown in the app's
  left panel. Avoid unnecessary redeploys, and check the monthly allowance before it
  runs low.

### 3.4 Visibility

The app is **public**: anyone with the address sees the sign-in page. Signing in still
needs:
- the SMS code to an active admin's phone;
- the authenticator code;
- the sign-in limits and the gate key.

The database refuses admin powers without the authenticator step. Share the address only
with admins.

Netlify can make the app **private** instead. Then only people signed in to your Netlify
team can open it, which is an extra lock, but every admin needs a Netlify team seat and
must sign in to Netlify first, on their phone too.

### 3.5 When something is wrong

| What you see | Cause |
|---|---|
| Netlify's own "Page not found" on every page | The Next.js runtime didn't run: check `admin/netlify.toml` is on `main` and the base directory is `admin` |
| "Your project's URL and Key are required to create a Supabase client" | The two `NEXT_PUBLIC_` keys are missing from **Keys and secrets**, or the site was built before they were added: add them and redeploy |
| "Request refused" after clicking anything | `DASHBOARD_ORIGIN` doesn't exactly match the address bar |
| The SMS code is always refused | `DASHBOARD_GATE_KEY` doesn't match Vault `dash_gate_key`, or the Vault secret is missing |
| "This site is private" on a phone | The app is private: sign in to Netlify in that browser, or make it public (§3.4) |

**Check the security headers:**
```bash
curl -sI https://dispatch-solb.netlify.app/login | grep -iE "content-security|x-frame|referrer|cache-control"
```
Expect four lines: the dashboard sets a strict content policy, no framing, no referrer
and no caching.

---

## 4. Lost or new phone: authenticator recovery

1. **Supabase → Authentication → Users →** find the admin (search the phone number) →
   **Multi-Factor Authentication** → delete their TOTP factor. Or, in the SQL Editor:
   ```sql
   DELETE FROM auth.mfa_factors WHERE user_id = '<admin user id>' AND factor_type = 'totp';
   ```
2. Also end their sessions (Supabase → the user → **Sign out user**, if shown), in case
   the old phone was stolen.
3. The admin signs in again: SMS code, then **Show the QR code** to set up the new phone.

Until then they have no admin powers. Do this only after confirming it's really them,
by phone, on a number you already know.

---

## 5. A compromised admin account: containment

**Act in this order:**

1. **Suspend the admin role at once** (SQL Editor). Their admin powers stop on their next
   request, because every check reads the role live:
   ```sql
   UPDATE public.user_roles SET status = 'suspended', suspended_reason = 'Security: suspected compromise'
   WHERE user_id = '<admin user id>' AND role = 'admin';
   ```
2. **End their sessions and remove the authenticator:** §4 steps 1 and 2.
3. **If the dashboard host or a laptop with `.env.local` may be affected:** rotate
   `DASHBOARD_GATE_KEY` (with Vault) and `DASHBOARD_SESSION_SECRET` (§2.6).
4. **See everything they did and viewed:**
   ```sql
   SELECT at, action, target_type, target_id, details
   FROM public.admin_audit_log
   WHERE admin_id = '<admin user id>' AND at > '<suspected start, e.g. 2026-12-01 00:00+01>'
   ORDER BY at;
   ```
5. **Undo what's needed:**
   - commission payments: reverse them (Commission page, or `reverse_commission_entry`
     in the SQL Editor);
   - approved bank accounts: revoke them;
   - wrongly confirmed payments: open and resolve a dispute as not paid;
   - settings and the company account: set them back. The audit log has the old values,
     and `company_payment_account_changes` has the account history.

   Everything they viewed (bank numbers, KYC photos) is listed as `view_*`: tell the
   people affected if needed.

**What limits the damage:**
- no service-role key anywhere;
- the second step is enforced in the database;
- the money ledger can't be edited, only reversed;
- every action and view is logged and can't be erased;
- sessions are short;
- admins can't act on their own records.

---

## 6. Day to day

**Unlock an admin after too many wrong codes** (SQL Editor):

```sql
DELETE FROM public.admin_signin_attempts WHERE admin_user_id = '<admin user id>';
```

**Weekly review of sensitive views** (read-only):

```sql
SELECT p.full_name, l.action, count(*) AS times, max(l.at) AS last
FROM public.admin_audit_log l JOIN public.profiles p ON p.id = l.admin_id
WHERE l.at > now() - interval '7 days' AND l.action IN ('view_bank_account', 'view_kyc_photos')
GROUP BY 1, 2 ORDER BY times DESC;
```

**All actions in the last day:** the **Audit log** page, or:

```sql
SELECT at, action, target_type, details FROM public.admin_audit_log
WHERE at > now() - interval '1 day' ORDER BY at DESC;
```

**Adding another admin:** §2.3 (all three steps, including the email address), then they
set up their authenticator through the dashboard (no bootstrap mode needed once
everything is live). Granting the role from a
dashboard admin login is recorded as `grant_role`; from the SQL Editor it isn't, so note
who did it.

---

## 7. Running it locally

```bash
cd ~/Desktop/projects/dispatch/admin && npm ci && npm run dev
```

- It uses about 0.5–1 GB of RAM while running, against the **hosted** project (the
  values in `admin/.env.local`). Stop it with Ctrl+C.
- Tests and checks, which are light:
  ```bash
  npm run typecheck && npm test
  ```
- `npm run build` checks the production build (CI runs it too). Close other apps first
  on a low-memory Mac.
