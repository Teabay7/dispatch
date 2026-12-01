# Rider online/offline and live location

How it works:
- An **approved** rider with an **active** rider role, a **verified bank account**
  (see `rider-bank-account-admin.md`) and **no commission due** (see
  `commission-admin.md`) sees an Online/Offline switch on home. The database refuses
  everyone else, whatever the app does.
- While online, the app sends the rider's position to `rider_locations` (one row per
  rider: the current position only):
  - after moving at least 50 m, at most every 30 s;
  - and at least every 2 minutes while standing still (a heartbeat).
- `updated_at` is set by the server, so a phone cannot fake freshness.
- A rider with no update for `app_settings.rider_stale_after_minutes` (default **5**)
  is **stale**: treated as offline. A pg_cron job (below) sets stale riders offline
  every minute and sends them a "You're offline" push notification. Riders with an
  order in `accepted` or `picked_up` are left online (see "Background sharing").
- Going offline deletes the rider's location row. This covers every way of going
  offline:
  - the rider turns the switch off;
  - suspension of the rider role;
  - KYC rejection;
  - the stale sweep.
- Who can read a location: the rider themselves and admins. The customer of an order
  sees the assigned rider's position only while that order is `accepted` or
  `picked_up` (through `get_assigned_rider_location`), and nobody else's.
- Retention: no location history is kept: one row per rider, the current position,
  deleted when the rider goes offline. A rider mid-job keeps their last position until
  the job ends.

## Background sharing (feature 9)

**Builds made from feature 9 onwards (Android):** when the rider taps **Go online**, the
app starts a **location foreground service**. Android shows a permanent notification,
**"Dispatch: you're online"**, and the service keeps sending with the screen locked or
the app in the background.

- **Permission:** only "While using the app" with "Precise". The app never asks for
  "Allow all the time", and the build has no `ACCESS_BACKGROUND_LOCATION`. Android lets
  a service started from the rider's own tap keep location access while it runs.
- **Disclosure first:** before the permission prompt, the rider sees what is collected,
  when and why (wording in `lib/riderOnline.ts`, `LOCATION_DISCLOSURE`). They can read it
  again from "What location we share, and when" on the online card.
- **Intervals:** the service asks Android for a position about every **60 s** (balanced
  accuracy: Wi-Fi and mobile network, GPS only when needed), with no distance filter. It
  **sends** a position after moving 50 m (at most every 30 s), and at least every
  2 minutes as a heartbeat. The server rules (stale window, sweep, dispatch filter) are
  unchanged.
- **Starts only from a tap.** The service starts only from the rider's own **Go online**
  (or **Share in background**) tap while the app is on screen. Never from the background
  task, a push notification, or reopening the app. A unit test checks the code for this.
- **Stops** when the rider goes offline, signs out, loses access (suspended, rejected,
  commission due), or when the server refuses a position. With no sign-in in the
  background, the task stops itself. Through short network drops it keeps going.
- **Sign-in in the background:** the task refreshes the Supabase session itself when it
  expires within 2 minutes, because timers may not run in the background.
- **Logs:** the task logs fixed codes only (`dispatch-bg: retry_send` and so on), never
  coordinates, tokens, addresses or phone numbers.
- **App swiped away:** the service is set to keep running. If the phone stops it anyway,
  no positions arrive, the sweep sets the rider offline after the stale window, and the
  rider gets a **"You're offline"** push notification. Reopening the app shows that they
  were set offline. If the service stopped but the server still has them online,
  sharing continues while the app is open, with a **Share in background** button.
- **Riders mid-job are never swept.** A rider with an order in `accepted` or `picked_up`
  stays online even when their location is stale: going offline would delete their
  position, so they could not mark arrival at the drop-off, and the customer would lose
  their last position. The customer sees **"Last seen at HH:MM"** once the position is
  older than the stale window. The sweep catches the rider on its first run after the
  job ends.
- **If a rider is offline mid-job** (went offline themselves) and taps "I've arrived at
  the drop-off", the app says: "You're offline. Go back to home and tap Go online, then
  try again."

**Older builds (Expo Go, or builds made before feature 9):** the app falls back to
foreground-only sharing. The online card keeps the yellow **"Keep Dispatch open while
you are online…"** notice. **Do not remove that notice:** it shows whenever sharing is
foreground only.

**What can still stop sharing (tell riders):**
- **Phone battery managers** kill background apps even with a notification showing:
  Tecno and Infinix (Phone Master / HiOS / XOS), itel, Xiaomi (MIUI), Samsung ("Put
  unused apps to sleep"), Huawei and Honor, Oppo and Realme. The online card shows a
  **battery card** with steps for the rider's brand when battery optimisation or battery
  saver is on.
- **Android's Battery Saver** can delay positions.
- **Location turned off**, airplane mode, or no network for longer than the stale window.

---

## 0. Before deploying this migration (read-only, once)

Run this in the **SQL Editor** on the hosted project **before**
`supabase db push`:

```sql
SELECT
  (SELECT count(*) FROM public.app_settings)                           AS app_settings_rows,        -- must be 1
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (table_name, column_name) IN (('app_settings', 'rider_stale_after_minutes'),
                                        ('rider_details', 'online_since'),
                                        ('rider_locations', 'accuracy_m')))   AS new_columns_present,      -- must be 0
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('expire_stale_riders', 'rider_stale_cutoff',
                        'clear_rider_location_when_offline', 'stamp_rider_online_since')) AS new_functions_present, -- must be 0
  (SELECT count(*) FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'rider_locations'
      AND policyname IN ('rider_locations_select_own_assigned_or_admin',
                         'rider_locations_insert_own', 'rider_locations_update_own')) AS old_policies_present,     -- must be 3
  (SELECT count(*) FROM pg_trigger WHERE tgname = 'rider_locations_touch')  AS touch_trigger_present,    -- must be 1
  (SELECT max(version) FROM supabase_migrations.schema_migrations)     AS latest_migration,         -- must be 20261122100000
  (SELECT count(*) FROM public.rider_details WHERE is_online)          AS riders_online_now;        -- for information
```

If any value differs from the comment, stop and ask before pushing. The migration
drops the three old policies and the trigger by name, so it fails if they are
missing.

Then deploy:
```
supabase db push
```

---

## 1. Turn on the stale sweep (pg_cron, once)

**Enable the extension.** Use either route:
- **Database → Extensions**: search `pg_cron` and switch it on. Keep the default
  schema.
- **Integrations → Cron**: click **Enable pg_cron**.

**Schedule the job** in the **SQL Editor**. It runs every minute. Re-running this
updates the same job; it does not create a second one:

```sql
SELECT cron.schedule(
  'expire-stale-riders',
  '* * * * *',
  $$SELECT public.expire_stale_riders()$$
);
```

**Confirm the job exists:**

```sql
SELECT jobid, jobname, schedule, command, active
FROM cron.job
WHERE jobname = 'expire-stale-riders';
```

You should see one row with `active = true`.

**See recent runs:**

```sql
SELECT r.start_time, r.end_time, r.status, r.return_message
FROM cron.job_run_details r
JOIN cron.job j ON j.jobid = r.jobid
WHERE j.jobname = 'expire-stale-riders'
ORDER BY r.start_time DESC
LIMIT 20;
```

Reading the results:
- `status` should be `succeeded`. `return_message` is just `1 row`; it does not
  show how many riders were expired.
- A `failed` row shows the error in `return_message`.

**Optional housekeeping.** pg_cron keeps a row per run: about 1,440 a day for this
job. To trim the history weekly, schedule a second job:

```sql
SELECT cron.schedule(
  'trim-cron-history',
  '0 3 * * 0',
  $$DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days'$$
);
```

**To stop the sweep:**
```sql
SELECT cron.unschedule('expire-stale-riders');
```

Without the job, the rule still applies: stale riders will be filtered out by
dispatch (below). But `is_online` stays `true` and their last position stays in the
table until they go offline.

---

## 2. Settings

The stale window is in minutes, between 1 and 60:

```sql
UPDATE public.app_settings SET rider_stale_after_minutes = 5;
```

Keep it well above 2 minutes, the app's heartbeat. Otherwise riders who are standing
still get set offline.

## 3. Admin queries

Online riders, when they were last heard from, and whether they are stale:

```sql
SELECT p.phone, rd.full_name, rd.online_since, rl.updated_at AS last_location_at,
       rl.accuracy_m,
       COALESCE(rl.updated_at, rd.online_since) < public.rider_stale_cutoff() AS stale
FROM public.rider_details rd
JOIN public.profiles p ON p.id = rd.user_id
LEFT JOIN public.rider_locations rl ON rl.rider_id = rd.user_id
WHERE rd.is_online
ORDER BY last_location_at DESC NULLS LAST;
```

To run the sweep by hand (this **changes data**: stale riders go offline):

```sql
SELECT public.expire_stale_riders() AS riders_set_offline;
```

Privacy:
- Do not copy rider positions out of the dashboard.
- Do not share screenshots that show them.

Riders mid-job whose location is stale (the sweep leaves them online on purpose):

```sql
SELECT rd.full_name, o.payment_reference, o.status, rl.updated_at AS last_location_at
FROM public.rider_details rd
JOIN public.orders o ON o.rider_id = rd.user_id AND o.status IN ('accepted', 'picked_up')
LEFT JOIN public.rider_locations rl ON rl.rider_id = rd.user_id
WHERE rd.is_online
  AND COALESCE(rl.updated_at, rd.online_since) < public.rider_stale_cutoff();
```

Call them: their phone has stopped sending. If they can't recover location, an admin can
mark arrival with `admin_mark_arrived_at_dropoff` (see `delivery-payment-admin.md` §4).

"You're offline" notifications sent by the sweep, per day:

```sql
SELECT date_trunc('day', created_at) AS day, count(*) AS set_offline, count(*) FILTER (WHERE status = 'sent') AS sent
FROM public.push_notifications WHERE kind = 'set_offline'
GROUP BY 1 ORDER BY 1 DESC LIMIT 14;
```

A high count means riders' phones are stopping the app: check the battery advice with
them.

## 4. Dispatch

Dispatch is built: see `dispatch-admin.md`. It uses the rule below (a fresh location,
not just `is_online`) in `rider_can_take_job()`.


When picking riders, never rely on `is_online` alone. Also require a fresh location,
so a stale rider is never offered an order between sweeps:

```sql
... FROM public.rider_details rd
JOIN public.rider_locations rl ON rl.rider_id = rd.user_id
JOIN public.user_roles ur ON ur.user_id = rd.user_id AND ur.role = 'rider' AND ur.status = 'active'
WHERE rd.is_online
  AND rd.kyc_status = 'approved'
  AND rl.updated_at >= public.rider_stale_cutoff()
```

Dispatch is also where customer read access to `rider_locations` comes back: only
for the customer's own order, and only from `accepted` onwards.


---

## 5. Deploying feature 9 (background location)

### Before `supabase db push` (read-only)

```sql
SELECT
  (SELECT max(version) FROM supabase_migrations.schema_migrations)                    AS latest_migration,       -- 20261202100000
  (SELECT count(*) FROM pg_constraint WHERE conname = 'push_notifications_kind_check') AS kind_check,             -- 1
  (SELECT count(*) FROM pg_constraint WHERE conname = 'push_errors_source_check')      AS source_check,           -- 1
  (SELECT pg_get_constraintdef(oid) LIKE '%set_offline%' FROM pg_constraint
    WHERE conname = 'push_notifications_kind_check')                                    AS has_set_offline,        -- false
  (SELECT count(*) FROM cron.job WHERE jobname = 'expire-stale-riders' AND active)      AS stale_sweep_scheduled,  -- 1
  (SELECT count(*) FROM public.rider_details WHERE is_online)                           AS riders_online_now;      -- for information
```

If any value differs from the comment, stop and ask. Then:

```bash
supabase db push --remote --dry-run
```

It should list only `20261203100000_rider_set_offline_push.sql`. Then:

```bash
supabase db push --remote
```

### After the push (read-only)

```sql
SELECT
  (SELECT pg_get_constraintdef(oid) LIKE '%set_offline%' FROM pg_constraint
    WHERE conname = 'push_notifications_kind_check')                                     AS has_set_offline,    -- true
  pg_get_functiondef('public.expire_stale_riders()'::regprocedure) LIKE '%set_offline%'  AS sweep_notifies,     -- true
  pg_get_functiondef('public.expire_stale_riders()'::regprocedure) LIKE '%''accepted'', ''picked_up''%' AS skips_mid_job, -- true
  has_function_privilege('authenticated', 'public.expire_stale_riders()', 'EXECUTE')     AS clients_can_run;    -- false
```

The `expire-stale-riders` cron job keeps running the same function; nothing to
reschedule.

### New development build

The location service, the battery check and the task are native: install a new build
(see `push-notifications-admin.md` §3 step 6):

```bash
npx eas-cli@latest build --profile development --platform android
```
