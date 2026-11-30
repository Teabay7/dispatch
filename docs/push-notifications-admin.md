# Push notifications: setup, admin and test guide

**What gets sent.** One notification per event, with fixed wording written by the
database. The only figures are an amount (`₦2,050`) and a distance (`1.2 km`). There is
never a name, address, phone number or account number, and on a secure lock screen
Android shows only that Dispatch sent something.

| To | When | Title |
|---|---|---|
| Customer | A rider accepts | Rider found |
| | The rider cancels before pickup | Finding another rider |
| | Picked up | Package picked up |
| | The rider marks arrival at the drop-off | Rider at the drop-off ("Pay ₦… to the rider's account shown in the app.") |
| | Payment confirmed during handover | Payment confirmed ("Your delivery PIN is ready…") |
| | Delivered | Delivered |
| | No rider found (once per search round) | No rider found |
| | The rider marks the order unpaid | Not delivered |
| Rider | A new offer | New delivery request ("1.2 km to pickup, ₦2,050. Open the app to accept.") |
| | The customer (or an admin) cancels their job | Job cancelled |
| | The customer taps "I've paid" | Customer says they paid |
| | An admin confirms the payment | Payment confirmed by Dispatch |
| | Their commission cycle becomes due | Commission due |

**Limits.**
- **Offers:** a rider shares location only while the app is open. A **new offer**
  notification therefore only reaches a rider who left the app in the last few minutes
  (`rider_stale_after_minutes`). Background location is the next feature.
- **Delivery isn't guaranteed:** push can be late or lost. Nothing in Dispatch depends
  on it; screens still refresh on their own and offers still time out.

**How it works.**
1. **The phone registers.** It sends its Expo push token to the server once the user
   allows notifications:
   - customers are asked after their first order;
   - riders are asked when they first go online;
   - each time, a one-line explanation comes first. "Not now" is remembered on that
     phone.
2. **Events are queued.** Database triggers add a row to `push_notifications` (the
   outbox) for each event.
   - A failure there **never** blocks the order, offer or commission change: it's
     recorded in `push_errors` instead.
3. **Sending.** The database starts the `send-push` Edge Function through `pg_net` as
   soon as the change is saved, and a pg_cron job retries every 30 s.
   - The function sends only rows it takes from the outbox, through Expo, and records
     the result.
   - Up to 3 attempts per row. Offer notifications expire with the offer; others expire
     after 1 hour.
4. **Tapping** a notification opens the order (customer) or the job (rider). Offers
   and "Commission due" open home.

**Secrets (never in the repo):**

| Name | Where | What |
|---|---|---|
| `PUSH_SENDER_SECRET` | Edge Function secret | Shared secret, 64 hex characters |
| `push_sender_secret` | Supabase Vault | The same value |
| `push_sender_url` | Supabase Vault | `https://<project-ref>.supabase.co/functions/v1/send-push` |
| `EXPO_ACCESS_TOKEN` | Edge Function secret | Expo access token, for "enhanced push security" |
| `GOOGLE_SERVICES_JSON` | Expo (EAS) file variable | Firebase `google-services.json` |
| FCM V1 service account key | Expo credentials | Uploaded with `eas credentials`, then deleted locally |

> **Privacy:** some queries below show order ids or counts per user. Use them only to
> run the service, and don't share screenshots of them.

---

## 0. Before deploying the migration (read-only, once)

```sql
SELECT
  (SELECT count(*) FROM pg_available_extensions WHERE name = 'pg_net')          AS pg_net_available,   -- 1
  (SELECT count(*) FROM pg_extension WHERE extname = 'supabase_vault')          AS vault_installed,    -- 1
  (SELECT count(*) FROM pg_extension WHERE extname = 'pg_cron')                 AS pg_cron_installed,  -- 1
  (SELECT count(*) FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name LIKE 'push\_%')                AS push_tables,        -- 0
  (SELECT count(*) FROM supabase_migrations.schema_migrations
    WHERE version = '20261202100000')                                           AS already_applied;    -- 0
```

If any value differs, stop. The migration installs `pg_net` itself; `pg_net_available =
0` means the project can't.

**Push the migration** from `main` after the PR is merged:

```bash
supabase db push --remote --dry-run
```

It should list only `20261202100000_push_notifications.sql`. Then:

```bash
supabase db push --remote
```

**After the push:**

```sql
SELECT
  (SELECT push_enabled::text || ' ' || push_hourly_cap_per_user FROM public.app_settings) AS settings,     -- true 60
  (SELECT count(*) FROM pg_extension WHERE extname = 'pg_net')                             AS pg_net,       -- 1
  (SELECT count(*) FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name IN ('push_tokens', 'push_notifications', 'push_errors')) AS tables, -- 3
  (SELECT count(*) FROM pg_trigger WHERE tgname IN ('orders_queue_push', 'dispatch_offers_queue_push',
                                                    'commission_cycles_queue_push', 'push_notifications_kick')) AS triggers, -- 4
  (SELECT count(*) FROM pg_policies WHERE tablename IN ('push_tokens', 'push_notifications', 'push_errors')) AS client_policies; -- 0
```

Until §1 is done, notifications are queued but nothing sends (rows end as `no_device`
or `expired`). Orders work exactly as before.

---

## 1. Deploy the function and set the secrets (dashboard, once)

1. **Make the shared secret** on your Mac. Don't paste it anywhere but the two places
   below:
   ```bash
   openssl rand -hex 32 | pbcopy
   ```
   It is now on your clipboard (64 characters, no spaces).
2. **Edge Function secret:** Dashboard → **Edge Functions** → **Secrets** → add
   `PUSH_SENDER_SECRET` and paste.
3. **Vault:** Dashboard → **Project Settings** (or **Database**) → **Vault** → **Add new
   secret**:
   - name `push_sender_secret`, value: paste the same secret;
   - name `push_sender_url`, value `https://<project-ref>.supabase.co/functions/v1/send-push`
     (your project ref is the part before `.supabase.co` in the project URL).

   Then clear your clipboard: copy any other text.
4. **Deploy the function** from `main`:
   ```bash
   supabase functions deploy send-push
   ```
   If the CLI says it targets the local stack, add `--remote` (as with `db push`).
   `config.toml` already sets `verify_jwt = false`; the function checks the shared
   secret itself.
5. **Check the function refuses strangers** (expect `{"error":"unauthorized"}`):
   ```bash
   curl -s -X POST https://<project-ref>.supabase.co/functions/v1/send-push
   ```
6. **Check the database can start it** (SQL Editor, expect `true`):
   ```sql
   SELECT public.kick_push_sender();
   ```
   A few seconds later, this should show status 200 and `"claimed"` in the body:
   ```sql
   SELECT status_code, left(content, 80) AS body, created
   FROM net._http_response ORDER BY created DESC LIMIT 1;
   ```
   A 401 means the two secrets differ: set both again from one new secret.

---

## 2. Schedule the retries and the purge (pg_cron, once)

```sql
SELECT cron.schedule('push-sweep', '30 seconds', $$SELECT public.kick_push_sender()$$);
SELECT cron.schedule('push-purge', '15 3 * * *', $$SELECT public.purge_push_history()$$);
```

Running them again updates the same jobs. **Confirm:**

```sql
SELECT jobname, schedule, active FROM cron.job WHERE jobname IN ('push-sweep', 'push-purge');
```

The daily `trim-cron-history` job from the dispatch guide also trims these runs.
`pg_net` keeps its own responses for 6 hours and then deletes them.

**To stop:** `SELECT cron.unschedule('push-sweep');` (the kill switch in §5 is quicker).

---

## 3. Expo and Firebase (once)

You need a free **Expo** account and a free **Firebase** project. Run the commands in
the project folder.

1. **Expo account and project.**
   ```bash
   npx eas-cli@latest login
   ```
   ```bash
   npx eas-cli@latest init
   ```
   `init` creates the project on expo.dev. Because the app uses `app.config.ts`, it may
   ask you to add the project id yourself: put it in `app.json` under
   `"expo": { "extra": { "eas": { "projectId": "<id>" } } }` (and `"owner"` if it asks).
   The project id is not a secret; commit that change.
2. **Firebase project.** At console.firebase.google.com:
   - **Add project** → name `Dispatch` → Google Analytics off.
   - **Add app** → Android → package name `com.tesneemltd.dispatch` → **Register app** →
     **Download google-services.json**. Skip the SDK steps.
   - Keep the file out of Git: it's already in `.gitignore`. For local builds you can
     leave it in the project root.
3. **Give EAS the Firebase file.** expo.dev → your project → **Environment variables** →
   **Add variable**:
   - name `GOOGLE_SERVICES_JSON`;
   - type **File**, upload `google-services.json`;
   - environments: development, preview and production;
   - visibility **Secret**.
4. **Give Expo the FCM key.** Firebase → **Project settings** → **Service accounts** →
   **Generate new private key** (downloads a JSON file). Then:
   ```bash
   npx eas-cli@latest credentials
   ```
   Choose **Android** → **development** → **Google Service Account** → **Manage your
   Google Service Account Key for Push Notifications (FCM V1)** → **Set up** → **Upload**
   and pick the JSON. Afterwards **delete the JSON from your Mac** (Expo keeps it). It is
   a real credential.
5. **Expo access token** (so only our server can send to our phones):
   - expo.dev → **Account settings** → **Access tokens** → **Create token** (name
     `send-push`). Copy it.
   - Dashboard → **Edge Functions** → **Secrets** → add `EXPO_ACCESS_TOKEN` with it.
   - **Only then** turn on **Enhanced security for push notifications** in your Expo
     project's settings. Turning it on first makes every send fail.
6. **Build the development app** (in Expo's cloud; the free tier may queue):
   ```bash
   npx eas-cli@latest build --profile development --platform android
   ```
   When it finishes, open the link on the phone and install the APK. Allow installs from
   that source if Android asks.
7. **Run it:** start the bundler and open the project from the **Dispatch** development
   app (not Expo Go):
   ```bash
   npx expo start --dev-client
   ```
   Rebuild only when native settings change (new native packages, `app.json`, Firebase);
   JavaScript changes load from `expo start` as before.

---

## 4. Watching

**The last hour by status** (expect mostly `sent`):

```sql
SELECT status, count(*) FROM public.push_notifications
WHERE created_at > now() - interval '1 hour' GROUP BY status ORDER BY count(*) DESC;
```

- `no_device`: the user hasn't allowed notifications, or signed out.
- `expired`: an offer ended (accepted, declined or timed out) before it went out, or a
  row waited over an hour.
- `capped`: that user went over the hourly cap.
- `failed`: 3 attempts failed. Look at `last_error`:

```sql
SELECT last_error, count(*) FROM public.push_notifications
WHERE status = 'failed' AND created_at > now() - interval '1 day' GROUP BY last_error;
```

| `last_error` | Meaning |
|---|---|
| `InvalidCredentials` | The FCM key in Expo is missing or wrong (§3 step 4) |
| `MismatchSenderId` | `google-services.json` doesn't match the FCM key's Firebase project |
| `MessageRateExceeded` | Too many to one phone; they retry |
| `http_error`, `network_error`, `bad_response` | Expo couldn't be reached; they retry |
| `no_result` | The function stopped mid-send twice; check the function logs |
| `DeviceNotRegistered` | The app was uninstalled; that device is turned off |

**Rows waiting too long** (should be 0 or close):

```sql
SELECT count(*) AS waiting_over_2_min FROM public.push_notifications
WHERE status IN ('queued', 'sending') AND created_at < now() - interval '2 minutes';
```

If this keeps growing: check §1 step 6 and that `push-sweep` runs (§2).

**Queueing errors** (should be empty; they never block an order):

```sql
SELECT created_at, source, order_id, sqlstate, message
FROM public.push_errors ORDER BY created_at DESC LIMIT 20;
```

**Devices per role** (counts only; tokens are never shown):

```sql
SELECT count(DISTINCT t.user_id) FILTER (WHERE r.role = 'customer') AS customers_with_push,
       count(DISTINCT t.user_id) FILTER (WHERE r.role = 'rider')    AS riders_with_push
FROM public.push_tokens t JOIN public.user_roles r ON r.user_id = t.user_id
WHERE t.disabled_at IS NULL;
```

---

## 5. Settings

| Setting | Default | Allowed | Meaning |
|---|---|---|---|
| `push_enabled` | true | true / false | Kill switch: off means nothing is queued or sent |
| `push_hourly_cap_per_user` | 60 | 10 to 500 | Over this many in an hour, a user's events are recorded as `capped` and not sent |

**Turn push off at once** (for example if something sends the wrong text):

```sql
UPDATE public.app_settings SET push_enabled = false;
```

Rows already queued wait, and expire if they're older than their expiry when push is
turned back on (`true`). Orders, offers and payments are not affected either way.

---

## 6. Testing with one phone (development build)

The phone runs the **development build** (§3), signed in as the customer
`0800 000 0102`. Rider `0101` is played in SQL, and their notifications end as
`no_device` unless you also sign in as 0101 on a phone.

These TEST orders are labelled `TEST ORDER (payment test) push…`, so the delivery and
payment guide's steps and cleanup work on them unchanged.

**N** (watch the notifications for the TEST customer):

```sql
SELECT n.created_at, n.kind, n.role, n.status, n.attempts, n.last_error
FROM public.push_notifications n JOIN public.profiles p ON p.id = n.user_id
WHERE p.phone IN ('2348000000101', '2348000000102')
ORDER BY n.created_at DESC LIMIT 15;
```

### 6a. Allow notifications

1. Open the app, signed in as 0102. Place a real order (any short trip in Ede).
2. After **Confirm order**, the explanation appears: tap **Allow**, then **Allow** in
   Android's own prompt.
3. Check the phone registered:
   ```sql
   SELECT count(*) AS devices FROM public.push_tokens t JOIN public.profiles p ON p.id = t.user_id
   WHERE p.phone = '2348000000102' AND t.disabled_at IS NULL;   -- 1
   ```
4. If no TEST rider is dispatchable, that order ends **No rider found** within the
   search time. Expect that notification. Then cancel it in the app.

### 6b. Rider found and picked up

```sql
DO $$
DECLARE
  v_rider uuid := (SELECT id FROM public.profiles WHERE phone = '2348000000101');
  v_customer uuid := (SELECT id FROM public.profiles WHERE phone = '2348000000102');
  v_order uuid;
BEGIN
  IF v_rider IS NULL OR v_customer IS NULL THEN
    RAISE EXCEPTION 'Sign in with the rider and the customer numbers in the app once first';
  END IF;
  INSERT INTO public.orders
    (customer_id, status, pickup_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
     price_kobo, commission_kobo, distance_m, distance_source, package_description, dispatch_round)
  VALUES (v_customer, 'rider_requested',
          'TEST ORDER (payment test) push pickup, Ede', 7.7350, 4.4360,
          'TEST ORDER (payment test) push drop-off, Ede', 7.7450, 4.4450,
          205000, 30750, 2350, 'routes', 'TEST package', 1)
  RETURNING id INTO v_order;
  INSERT INTO public.order_contacts (order_id, receiver_name, receiver_phone)
  VALUES (v_order, 'TEST Receiver', '2348000000104');

  -- The rider is assigned (as an admin would), then picks up through the app's functions.
  UPDATE public.orders
     SET status = 'accepted', rider_id = v_rider, accepted_at = now(),
         payee_account_id = (SELECT id FROM public.rider_bank_accounts WHERE rider_id = v_rider AND status = 'verified')
   WHERE id = v_order;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_rider, 'role', 'authenticated')::text, true);
  PERFORM public.mark_arrived_at_pickup(v_order);
  PERFORM public.mark_picked_up(v_order);
END $$;
```

- **Phone** (within a few seconds, app open or not): **Rider found**, then **Package
  picked up**.
- **N:** both `sent`. If they're `queued` for more than a minute, see §4.
- **If you get "duplicate key … orders_one_active_job_per_rider":** rider 0101 still has
  a job open. Run the delivery guide's cleanup (§6) first.

### 6c. Payment and handover

Follow the **delivery and payment guide**, §5b to §5e, with rider 0101. Its queries
find this order by its label.

- **After 5b:** **Rider at the drop-off**, with "Pay ₦2,050 to the rider's account shown
  in the app." No account number is in the notification.
- **5c**, tap **I've paid** on the phone: nothing for the customer. N shows a
  `customer_paid` row for the rider (`no_device`).
- **After 5d:** **Payment confirmed**: "Your delivery PIN is ready in the app…". The PIN
  itself is never in the notification.
- **After 5e:** **Delivered**.

### 6d. Tapping, background and lock screen

1. **App in the background:** press Home, run another 6b, and tap **Rider found**. The
   order screen opens.
2. **App closed:** swipe the app away, run 6c's 5b step, tap the notification. The app
   starts on that order.
3. **Lock screen:** lock the phone with a PIN or pattern and trigger the next step. The
   lock screen shows only that **Dispatch** sent a notification; the text shows after
   unlocking.

### 6e. Kill switch

```sql
UPDATE public.app_settings SET push_enabled = false;
```

Run another 6b: **no** notification, and N shows **no new rows**. The order still moves
as normal. Then turn it back on:

```sql
UPDATE public.app_settings SET push_enabled = true;
```

### 6f. Sign-out

Sign out in the app, then run the devices query from 6a: expect **0**. Sign in again:
the phone registers again without asking (permission was already given). Expect 1.

### 6g. Clean up

Run the **delivery and payment guide §6** (open TEST orders, disputes, flags, offline
riders, and the commission reversal). It covers these orders through their label. Then
check nothing is stuck:

```sql
SELECT count(*) AS waiting FROM public.push_notifications n JOIN public.profiles p ON p.id = n.user_id
WHERE p.phone IN ('2348000000101', '2348000000102') AND n.status IN ('queued', 'sending');   -- 0
```

Outbox rows stay until the daily purge removes them after 30 days.
