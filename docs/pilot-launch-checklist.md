# Pilot launch checklist (Ede, bikes)

One list to go through before the pilot opens to real customers and riders. Each item
says **how to check it** and links to the guide that already explains the setup; this
file does not repeat those steps.

- Tick an item only after you have checked it on the **hosted** project or the
  **production** build, not locally.
- Every SQL query below is **read-only** (SELECT). Run them in the Supabase dashboard →
  SQL Editor.
- Put a name next to each section (who checks it) and a date.
- SPEC.md §10 is the source of truth for every value here. If this list and §10
  disagree, §10 wins; fix this list.

| Section | Owner | Done on |
|---|---|---|
| 0. Open decisions |  |  |
| 1. Supabase (hosted) |  |  |
| 2. SMS (Termii) |  |  |
| 3. Google Cloud |  |  |
| 4. App build (EAS) |  |  |
| 5. Google Play |  |  |
| 6. Admin dashboard |  |  |
| 7. Clean-up |  |  |
| 8. Riders and launch day |  |  |

---

## 0. Open decisions (settle these first)

These are not checks: each needs a decision or a change before launch.

- [ ] **Supabase URL and key for production builds.** EAS's `production` environment
  only has `GOOGLE_SERVICES_JSON`. `EXPO_PUBLIC_SUPABASE_URL` and
  `EXPO_PUBLIC_SUPABASE_ANON_KEY` live only in the local `.env`, which EAS cloud builds
  don't see, so a production build made in the cloud would stop at start-up with
  "Missing EXPO_PUBLIC_SUPABASE_URL…". Add both to **expo.dev → Project → Environment
  variables → production** (the anon key is public by design; never add the
  service-role key). Do the same for `preview` if preview builds go to testers.
- [ ] **Privacy policy URL.** Google Play needs a public privacy policy (and the Data
  safety form points at it). The only privacy page is on the unmerged `feat/website`
  branch. Decide: finish and publish that site, or host the policy elsewhere.
- [ ] **Pausing new orders in an emergency.** There is no dedicated switch. What exists
  today: setting the Ede service area to inactive makes every new quote fail, but
  customers see *"The drop-off point is outside the Dispatch service area"*, which is
  misleading. Orders already running are not affected. Decide whether that is good
  enough for the pilot or a proper "orders paused" message is needed (a new feature,
  not in SPEC.md).
  ```sql
  -- What it would change (do NOT run the UPDATE unless you mean to pause):
  SELECT name, active FROM public.service_areas;
  -- UPDATE public.service_areas SET active = false WHERE name = 'Ede, Osun State';
  ```
- [ ] **Support contact.** Decide the phone number and WhatsApp that customers and
  riders use. The app tells people that Dispatch will contact them for disputes and bank
  account changes; someone has to answer.

---

## 1. Supabase (hosted project)

### 1.1 Database and functions are current
- [ ] All migrations are applied (13 today). From the repo root, with the project linked:
  ```bash
  supabase migration list
  ```
  Every row shows the same version under **Local** and **Remote**.
- [ ] Edge Functions are deployed from `main`: `places`, `quote-order`, `send-push`,
  `send-sms`. Check **Edge Functions** in the dashboard: each shows a recent deploy.
  Deploy steps: [orders-admin.md](orders-admin.md) §2,
  [push-notifications-admin.md](push-notifications-admin.md) §1,
  [phone-otp-setup.md](phone-otp-setup.md) §2.
- [ ] Function secrets are set: **Edge Functions → Secrets** lists these names (never
  copy values anywhere):
  `GOOGLE_MAPS_API_KEY`, `SEND_SMS_HOOK_SECRET`, `TERMII_API_KEY`, `TERMII_SENDER_ID`,
  `TERMII_BASE_URL`, `TERMII_CHANNEL` (if used), `PUSH_SENDER_SECRET`, `EXPO_ACCESS_TOKEN`.

### 1.2 Row Level Security is on everywhere
- [ ] This returns **no rows**:
  ```sql
  SELECT tablename FROM pg_tables
   WHERE schemaname = 'public' AND NOT rowsecurity;
  ```

### 1.3 Settings match SPEC.md §10
- [ ] Run this and compare it with the **Expected** column:
  ```sql
  SELECT base_fee_kobo, per_km_rate_kobo, commission_bps, commission_trips_per_cycle,
         awaiting_payment_refuse_after_minutes, customer_unpaid_flag_after,
         customer_late_cancel_flag_after, false_dispute_flag_after,
         offer_timeout_seconds, dispatch_max_radius_m, dropoff_arrival_radius_m,
         push_enabled
    FROM public.app_settings WHERE id = 1;
  ```

  | Setting | Expected | From |
  |---|---|---|
  | `base_fee_kobo` | 60000 (₦600) | §10.2 |
  | `per_km_rate_kobo` | 60000 (₦600/km) | §10.2 |
  | `commission_bps` | 1500 (15%) | §10.3 |
  | `commission_trips_per_cycle` | 4 | §10.9 |
  | `awaiting_payment_refuse_after_minutes` | 15 | §10.4 |
  | `customer_unpaid_flag_after` | 2 | §10.5 |
  | `customer_late_cancel_flag_after` | 3 | §10.6 |
  | `false_dispute_flag_after` | 3 | §10.11 |
  | `offer_timeout_seconds` | 30 (pilot default) | dispatch-admin.md §2 |
  | `dispatch_max_radius_m` | 5000 (pilot default) | dispatch-admin.md §2 |
  | `dropoff_arrival_radius_m` | 500 (pilot default) | delivery-payment-admin.md §1 |
  | `push_enabled` | true | push-notifications-admin.md §5 |

  Change settings only in the admin dashboard (**Settings**), so each change is
  recorded in the audit log.
- [ ] The service area is Ede only, and active:
  ```sql
  SELECT name, center_lat, center_lng, radius_m, active FROM public.service_areas;
  ```
  Expected: one row, `Ede, Osun State`, radius 10000, `active = true`.

### 1.4 Scheduled jobs (pg_cron)
- [ ] All six jobs exist and are active:
  ```sql
  SELECT jobname, schedule, active FROM cron.job ORDER BY jobname;
  ```

  | Job | Set up in |
  |---|---|
  | `dispatch-sweep` | [dispatch-admin.md](dispatch-admin.md) §1 |
  | `trim-cron-history-daily` | [dispatch-admin.md](dispatch-admin.md) §1 |
  | `expire-stale-riders` | [rider-online-location.md](rider-online-location.md) §1 |
  | `trim-cron-history` | [rider-online-location.md](rider-online-location.md) §1 |
  | `push-sweep` | [push-notifications-admin.md](push-notifications-admin.md) §2 |
  | `push-purge` | [push-notifications-admin.md](push-notifications-admin.md) §2 |

- [ ] None of them is failing:
  ```sql
  SELECT j.jobname, r.status, r.return_message, r.start_time
    FROM cron.job_run_details r JOIN cron.job j USING (jobid)
   WHERE r.start_time > now() - interval '1 hour' AND r.status <> 'succeeded'
   ORDER BY r.start_time DESC;
  ```
  Expected: no rows.

### 1.5 Auth (phone sign-in)
Steps: [phone-otp-setup.md](phone-otp-setup.md) §2.
- [ ] **Authentication → Sign In / Providers → Phone** is on; SMS OTP expiry is 300 s.
- [ ] **Authentication → Hooks → Send SMS hook** points at the `send-sms` function.
- [ ] **Authentication → Rate Limits**: 60 s between SMS sends, and an hourly SMS cap you
  are willing to pay for.
- [ ] **The test phone numbers are removed** (`2348000000101`, `…102`, `…103` with code
  `123456`). While they exist, anyone who knows them can sign in as those accounts.

---

## 2. SMS (Termii)
- [ ] The sender ID (`TERMII_SENDER_ID`) is **approved** in the Termii dashboard. In
  Nigeria an unapproved sender ID means messages are not delivered, or not delivered to
  DND numbers.
- [ ] The Termii balance covers at least the first month. Estimate: expected sign-ins
  per day × 30 × the price per SMS, plus margin for resends.
- [ ] Balance alerts are turned on in Termii, sent to someone who will act on them.
- [ ] A real number on each major network (MTN, Airtel, Glo, 9mobile) receives the code
  within a minute. If one fails: **Edge Functions → send-sms → Logs**.

---

## 3. Google Cloud (Places and Routes)
Steps: [orders-admin.md](orders-admin.md) §1.
- [ ] The API key is restricted to the **Places API (New)** and **Routes API** only.
- [ ] A **billing budget alert** is set on the project, with email to two people.
- [ ] Per-API quotas are capped, as a second safety net behind the app's own limit
  (`google_calls_per_day`, default 2000):
  ```sql
  SELECT google_calls_per_day, quotes_per_hour, place_searches_per_hour
    FROM public.app_settings WHERE id = 1;
  ```

---

## 4. App build (EAS, Android)
- [ ] Section 0's Supabase variables are set in the EAS `production` environment.
- [ ] `GOOGLE_SERVICES_JSON` (Firebase, for push) is set for `production`. Check:
  expo.dev → Environment variables.
- [ ] Push credentials (FCM) are uploaded for the production package: expo.dev →
  Credentials → Android ([push-notifications-admin.md](push-notifications-admin.md) §3).
- [ ] A production build is made from `main`:
  ```bash
  eas build --platform android --profile production
  ```
- [ ] That build is installed on a real phone and passes a smoke test: sign in with a
  real number, place an order as a customer, accept and deliver it as a rider, confirm
  payment, enter the PIN, rate it.
- [ ] The rider side is tested on a **Tecno or Infinix** phone, with the battery steps
  from [rider-online-location.md](rider-online-location.md) applied: the rider stays
  online with the screen locked for 10+ minutes.
- [ ] Background location: the release build check in
  [play-store-location.md](play-store-location.md) §0 passes.

---

## 5. Google Play
Everything is prepared in [play-store-location.md](play-store-location.md); this is the
submission pass.
- [ ] Privacy policy URL is live (see section 0) and entered in Play Console → App content.
- [ ] Foreground service declaration and demo video (§2–§3).
- [ ] Data safety form (§4).
- [ ] Store listing: name, short and long description, screenshots, icon (§5).
- [ ] Release on an **internal testing** track first; promote to closed or production
  only after section 8's dry run.

---

## 6. Admin dashboard
Steps: [admin-dashboard.md](admin-dashboard.md).
- [ ] Live at `https://dispatch-solb.netlify.app` and built from the latest `main`.
  Security headers are present:
  ```bash
  curl -sI https://dispatch-solb.netlify.app/login | grep -iE "content-security|x-frame|referrer|cache-control"
  ```
- [ ] Every admin can sign in and has an authenticator enrolled:
  ```sql
  SELECT u.phone, f.factor_type, f.status
    FROM public.user_roles r
    JOIN auth.users u ON u.id = r.user_id
    LEFT JOIN auth.mfa_factors f ON f.user_id = u.id
   WHERE r.role = 'admin' AND r.status = 'active';
  ```
  Expected: every admin has a `totp` factor with status `verified`.
- [ ] At least **two** admins, so a lost phone doesn't lock everyone out. Both have read
  §4 (authenticator recovery) and §5 (compromised account).
- [ ] The **company bank account** for commission payments is set
  ([commission-admin.md](commission-admin.md) §1). Until it is, riders whose commission
  is due see "Contact Dispatch support for the account details".

---

## 7. Clean-up (test data out)
- [ ] Phone-test orders are removed. Count them first:
  ```sql
  SELECT count(*) FROM public.orders WHERE pickup_address LIKE 'TEST ORDER%';
  ```
  Then follow each guide's clean-up section, in this order:
  [history-ratings-admin.md](history-ratings-admin.md) §4,
  [delivery-payment-admin.md](delivery-payment-admin.md) §6,
  [dispatch-admin.md](dispatch-admin.md) §7.
  Expected afterwards: `0`.
- [ ] Test accounts are deleted, or kept and clearly not usable:
  ```sql
  SELECT id, phone, created_at FROM auth.users WHERE phone LIKE '2348000000%';
  ```
  Delete them in **Authentication → Users** once the test numbers are removed (§1.5).
- [ ] No rider is online from testing:
  ```sql
  SELECT count(*) FROM public.rider_details WHERE is_online;
  ```

---

## 8. Riders and launch day

### 8.1 Before opening
- [ ] Enough verified riders to answer orders, each with KYC approved **and** a
  verified bank account:
  ```sql
  SELECT count(*) FROM public.rider_details d
   WHERE d.kyc_status = 'approved'
     AND EXISTS (SELECT 1 FROM public.rider_bank_accounts b
                  WHERE b.rider_id = d.user_id AND b.status = 'verified');
  ```
  Agree a minimum (for example 5) before you open.
- [ ] Each rider has been shown: going online, the battery settings, confirming payment
  only from their own bank app (never a screenshot), the PIN handover, and paying
  commission with the reference code.
- [ ] **Dry run**: with the production build and real numbers, 3–5 real deliveries
  around Ede by staff, end to end, including one cancel and one "customer didn't pay".
  Check the dashboard Overview shows each state.

### 8.2 Launch day
- [ ] Morning: sections 1.4 (jobs), 2 (Termii balance) and 6 (admin sign-in) re-checked.
- [ ] Riders online at agreed times; at least one admin watching the dashboard.
- [ ] Support phone staffed during the hours you are open.

### 8.3 First week, every day
- [ ] Dashboard **Overview**: clear every non-zero card (KYC waiting, bank accounts,
  disputes, review flags, commission due, delivered but unpaid, orders stuck searching,
  jobs running long).
- [ ] **Edge Functions → Logs** for `send-sms`, `quote-order` and `send-push`: look for
  new errors.
- [ ] Google Cloud billing and Termii balance.
- [ ] Commission payments received by transfer are recorded the same day
  (dashboard → Commission), so riders aren't kept offline.

---

When every box is ticked, record the launch date and the `main` commit (and the EAS
build number) at the bottom of this file.

| Launched on | `main` commit | EAS build | By |
|---|---|---|---|
|  |  |  |  |
