-- Baseline schema guarantees that are true today and must stay true.
-- Run locally with: npx supabase db start && npx supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(16);

-- ---------------------------------------------------------------------------
-- Row Level Security: every table in public must have it, including future ones
-- ---------------------------------------------------------------------------
SELECT is(
  (SELECT array_agg(tablename::text ORDER BY tablename)
     FROM pg_tables
    WHERE schemaname = 'public' AND NOT rowsecurity),
  NULL,
  'RLS is enabled on every table in public'
);

SELECT tables_are(
  'public',
  ARRAY[
    'profiles', 'user_roles', 'rider_details', 'rider_locations', 'orders',
    'order_events', 'ratings', 'app_settings', 'rider_bank_accounts',
    'commission_cycles', 'commission_entries', 'company_payment_account',
    'company_payment_account_changes', 'service_areas', 'api_usage', 'order_quotes',
    'order_contacts', 'dispatch_offers', 'cancellation_events', 'admin_review_flags',
    'order_delivery_pins', 'order_payment_disputes', 'order_admin_actions',
    'push_tokens', 'push_notifications', 'push_errors',
    'admin_audit_log', 'admin_kyc_grants', 'admin_signin_attempts'
  ],
  'public schema has exactly the expected tables'
);

-- ---------------------------------------------------------------------------
-- Money is stored as integer kobo
-- ---------------------------------------------------------------------------
SELECT is(
  (SELECT array_agg(table_name || '.' || column_name ORDER BY table_name, column_name)
     FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name LIKE '%\_kobo'
      AND data_type <> 'bigint'),
  NULL,
  'every *_kobo column is bigint'
);

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres: triggers treat this as a trusted server context)
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, phone)
VALUES ('00000000-0000-0000-0000-0000000000c1', '2348000000001'),
       ('00000000-0000-0000-0000-0000000000d1', '2348000000002');

SELECT is(
  (SELECT count(*) FROM public.profiles
    WHERE id IN ('00000000-0000-0000-0000-0000000000c1',
                 '00000000-0000-0000-0000-0000000000d1')),
  2::bigint,
  'signing up creates a profile row'
);

INSERT INTO public.user_roles (user_id, role)
VALUES ('00000000-0000-0000-0000-0000000000c1', 'customer'),
       ('00000000-0000-0000-0000-0000000000d1', 'rider');

-- ---------------------------------------------------------------------------
-- Payment model: customers pay riders directly (docs/proposals/payment-model-change.md).
-- No wallet, withdrawals or provider payment records remain. (The three tables
-- are covered by tables_are above.)
-- ---------------------------------------------------------------------------
SELECT is(
  (SELECT array_agg(t.typname::text ORDER BY t.typname)
     FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
      AND t.typname IN ('payment_record_status', 'wallet_entry_type', 'withdrawal_status')),
  NULL,
  'the wallet, withdrawal and provider-payment enums are gone'
);

SELECT hasnt_function(
  'public', 'reject_wallet_mutation',
  'the wallet append-only trigger function is gone'
);

SELECT hasnt_column(
  'public', 'app_settings', 'min_withdrawal_kobo',
  'app_settings has no minimum withdrawal'
);

SELECT hasnt_column(
  'public', 'rider_details', 'bank_account_ref',
  'rider bank details live in rider_bank_accounts, not rider_details'
);

SELECT enum_has_labels(
  'public', 'payment_status',
  ARRAY['unpaid', 'awaiting_payment', 'paid', 'failed'],
  'orders keep their payment_status enum'
);

-- ---------------------------------------------------------------------------
-- app_settings is a single row
-- ---------------------------------------------------------------------------
SELECT throws_ok(
  $$INSERT INTO public.app_settings
      (id, base_fee_kobo, per_km_rate_kobo)
    VALUES (2, 0, 0)$$,
  '23514', NULL,
  'app_settings cannot have a second row'
);

-- ---------------------------------------------------------------------------
-- Trigger rules for a signed-in customer.
-- The triggers read the JWT claims, so setting them is enough to exercise the
-- rules independently of table privileges and RLS.
-- ---------------------------------------------------------------------------
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated","aal":"aal2"}',
  true
);

-- Orders: the server (database owner) can insert; clients can't write at all
-- (customers create orders from a quote, see 05_customer_orders).
SELECT lives_ok(
  $$INSERT INTO public.orders (id, customer_id, pickup_address, pickup_lat, pickup_lng,
      dropoff_address, dropoff_lat, dropoff_lng, price_kobo, commission_kobo)
    VALUES ('00000000-0000-0000-0000-0000000000f1', auth.uid(), 'A', 7.73, 4.43,
            'B', 7.75, 4.45, 0, 0)$$,
  'the server can insert an order'
);

SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$INSERT INTO public.orders (customer_id, pickup_address, pickup_lat, pickup_lng,
      dropoff_address, dropoff_lat, dropoff_lng, price_kobo, commission_kobo)
    VALUES (auth.uid(), 'A', 7.73, 4.43, 'B', 7.75, 4.45, 50000, 0)$$,
  '42501', NULL,
  'a client cannot insert an order directly'
);

SELECT throws_ok(
  $$UPDATE public.orders SET payment_status = 'paid'
     WHERE id = '00000000-0000-0000-0000-0000000000f1'$$,
  '42501', NULL,
  'a client cannot mark an order paid'
);

RESET ROLE;

SELECT throws_ok(
  $$INSERT INTO public.user_roles (user_id, role) VALUES (auth.uid(), 'admin')$$,
  'P0001', 'Cannot assign this role or status',
  'a client cannot grant themselves admin'
);

SELECT is(
  (SELECT count(*) FROM public.order_events
    WHERE order_id = '00000000-0000-0000-0000-0000000000f1'
      AND status = 'created'),
  1::bigint,
  'creating an order logs a created event'
);

-- The migration has no explicit GRANTs and relies on Supabase's default
-- privileges for the API roles. If a Supabase/CLI upgrade stops granting new
-- public tables automatically, this fails: add explicit GRANTs to a migration.
SELECT ok(
  has_table_privilege('authenticated', 'public.orders', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.orders', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.orders', 'UPDATE'),
  'authenticated can select orders (RLS decides which rows) but not write them'
);

SELECT * FROM finish();
ROLLBACK;
