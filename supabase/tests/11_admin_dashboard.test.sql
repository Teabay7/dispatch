-- Admin dashboard (feature 10): admin powers need the authenticator step (aal2), the
-- append-only audit log, identity from the login on every admin write (dash_ functions,
-- INSERT triggers, BEFORE UPDATE triggers), no acting on yourself, KYC files only during
-- a per-admin 2-minute grant, masked bank accounts with logged reveals, settings, the
-- sign-in gate key and throttle, and privileges. Writes without an admin login (the SQL
-- Editor, system functions, riders on their own rows) behave exactly as before.
-- Run locally with: supabase db start && supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(109);

-- ---------------------------------------------------------------------------
-- Fixtures (server context)
--   A1 = admin 901 "Ade Admin" (also a rider and a customer)   A2 = admin 902 (no name)
--   R1 = rider 911 (KYC pending, bank pending)   R2 = rider 912 (KYC approved, bank pending)
--   C1 = customer 921
-- ---------------------------------------------------------------------------
CREATE FUNCTION pg_temp.u(n integer) RETURNS uuid LANGUAGE sql AS
$$ SELECT ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

CREATE FUNCTION pg_temp.claims(p uuid, p_aal text) RETURNS text LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims',
     json_build_object('sub', p, 'role', 'authenticated', 'aal', p_aal)::text, true) $$;

CREATE FUNCTION pg_temp.server() RETURNS text LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims', '{}', true) $$;

CREATE FUNCTION pg_temp.audits(p_action text) RETURNS integer LANGUAGE sql SECURITY DEFINER AS
$$ SELECT count(*)::integer FROM public.admin_audit_log WHERE action = p_action $$;

CREATE FUNCTION pg_temp.audit_by(p_action text, p_target uuid) RETURNS uuid LANGUAGE sql SECURITY DEFINER AS
$$ SELECT admin_id FROM public.admin_audit_log WHERE action = p_action AND target_id IS NOT DISTINCT FROM p_target
    ORDER BY id DESC LIMIT 1 $$;

CREATE FUNCTION pg_temp.total_audits() RETURNS integer LANGUAGE sql SECURITY DEFINER AS
$$ SELECT count(*)::integer FROM public.admin_audit_log $$;

CREATE FUNCTION pg_temp.acct(p_rider integer) RETURNS uuid LANGUAGE sql SECURITY DEFINER AS
$$ SELECT id FROM public.rider_bank_accounts WHERE rider_id = pg_temp.u(p_rider) ORDER BY created_at DESC LIMIT 1 $$;

CREATE FUNCTION pg_temp.acct_field(p_id uuid, p_field text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS
$$ DECLARE v text; BEGIN EXECUTE format('SELECT %I::text FROM public.rider_bank_accounts WHERE id = $1', p_field)
   INTO v USING p_id; RETURN v; END $$;

CREATE FUNCTION pg_temp.make_rider(p_n integer, p_kyc text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE id uuid := pg_temp.u(p_n);
BEGIN
  INSERT INTO public.user_roles (user_id, role) VALUES (id, 'rider');
  INSERT INTO storage.objects (bucket_id, name) VALUES ('rider-kyc', id || '/id.jpg'), ('rider-kyc', id || '/s.jpg');
  INSERT INTO public.rider_details (user_id, full_name, bike_make_model, bike_colour, plate_number,
                                    id_photo_path, selfie_path, kyc_status, submitted_at)
  VALUES (id, 'Rider ' || p_n, 'Bajaj Boxer', 'Red', 'EDE-' || p_n, id || '/id.jpg', id || '/s.jpg',
          p_kyc::public.kyc_status, now());
  INSERT INTO public.rider_bank_accounts (rider_id, bank_name, account_number, account_name, name_match)
  VALUES (id, 'OPay', '70000' || lpad(p_n::text, 5, '0'), 'Rider ' || p_n, 'match');
END $$;

CREATE FUNCTION pg_temp.make_order(p_customer integer, p_rider integer, p_status text, p_payment text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE new_id uuid;
BEGIN
  INSERT INTO public.orders (customer_id, rider_id, status, payment_status, pickup_address, pickup_lat, pickup_lng,
                             dropoff_address, dropoff_lat, dropoff_lng, price_kobo, commission_kobo,
                             distance_m, distance_source, delivered_at)
  VALUES (pg_temp.u(p_customer), CASE WHEN p_rider IS NULL THEN NULL ELSE pg_temp.u(p_rider) END,
          p_status::public.order_status, p_payment::public.payment_status,
          'TEST pickup, Ede', 7.7350, 4.4360, 'TEST drop-off, Ede', 7.7450, 4.4450, 205000, 30750, 2350, 'routes',
          CASE WHEN p_status = 'delivered' THEN now() END)
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;

INSERT INTO auth.users (id, phone) VALUES
  (pg_temp.u(901), '2348000000901'), (pg_temp.u(902), '2348000000902'), (pg_temp.u(911), '2348000000911'),
  (pg_temp.u(912), '2348000000912'), (pg_temp.u(921), '2348000000921');
UPDATE public.profiles SET full_name = 'Ade Admin' WHERE id = pg_temp.u(901);
INSERT INTO public.user_roles (user_id, role) VALUES
  (pg_temp.u(901), 'admin'), (pg_temp.u(901), 'customer'), (pg_temp.u(902), 'admin'), (pg_temp.u(921), 'customer');
SELECT pg_temp.make_rider(901, 'pending');
SELECT pg_temp.make_rider(911, 'pending');
SELECT pg_temp.make_rider(912, 'approved');

CREATE TEMP TABLE ids (name text PRIMARY KEY, id uuid);
GRANT SELECT ON ids TO authenticated, anon;
CREATE FUNCTION pg_temp.id(p text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM ids WHERE name = p $$;

-- ---------------------------------------------------------------------------
-- Admin powers need the authenticator step
-- ---------------------------------------------------------------------------
SELECT pg_temp.claims(pg_temp.u(901), 'aal1');
SET LOCAL ROLE authenticated;
SELECT is(public.is_admin(), false, 'an admin without the authenticator step has no admin powers');
SELECT throws_ok($$SELECT * FROM public.dash_overview()$$, 'P0001', 'Admins only',
  'a dash_ function refuses an admin without the authenticator step');
SELECT results_eq($$SELECT admin_role_active, authenticator_done FROM public.dash_whoami()$$,
  $$VALUES (true, false)$$, 'whoami works before the authenticator step and says it is missing');
SELECT pg_temp.claims(pg_temp.u(901), 'aal2');
SELECT is(public.is_admin(), true, 'with the authenticator step the admin has admin powers');
SELECT is((SELECT display_name FROM public.dash_whoami()), 'Ade Admin (admin 0000)',
  'the admin''s identity is their name and the first 4 characters of their id');
SELECT pg_temp.claims(pg_temp.u(902), 'aal2');
SELECT is((SELECT display_name FROM public.dash_whoami()), 'Admin (admin 0000)', 'an admin with no name is "Admin"');
SELECT pg_temp.claims(pg_temp.u(921), 'aal2');
SELECT is(public.is_admin(), false, 'a customer is never an admin');
SELECT throws_ok($$SELECT * FROM public.dash_overview()$$, 'P0001', 'Admins only', 'a customer cannot use the dashboard');
RESET ROLE;
SELECT pg_temp.server();

SELECT ok(NOT has_function_privilege('anon', 'public.dash_overview()', 'EXECUTE'), 'signed-out users cannot call dash_ functions');

-- ---------------------------------------------------------------------------
-- The audit log is append-only
-- ---------------------------------------------------------------------------
SELECT pg_temp.claims(pg_temp.u(902), 'aal2');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT * FROM public.dash_overview()$$, 'an admin reads the overview');
SELECT throws_ok($$INSERT INTO public.admin_audit_log (admin_id, action, target_type) VALUES (auth.uid(), 'fake', 'order')$$,
  '42501', NULL, 'nobody can write the audit log directly');
RESET ROLE;
SELECT pg_temp.server();
INSERT INTO public.admin_audit_log (admin_id, action, target_type) VALUES (pg_temp.u(902), 'test_row', 'order');
SELECT throws_ok($$UPDATE public.admin_audit_log SET action = 'changed'$$, 'P0001', NULL, 'the audit log refuses updates, even by the server');
SELECT throws_ok($$DELETE FROM public.admin_audit_log$$, 'P0001', NULL, 'the audit log refuses deletes, even by the server');
SELECT throws_ok($$TRUNCATE public.admin_audit_log$$, 'P0001', NULL, 'the audit log refuses truncate, even by the server');

-- ---------------------------------------------------------------------------
-- KYC photos: only during a per-admin, per-rider 2-minute grant
-- ---------------------------------------------------------------------------
SELECT pg_temp.claims(pg_temp.u(911), 'aal1');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'rider-kyc'), 2,
  'a rider still sees their own two files');
SELECT pg_temp.claims(pg_temp.u(902), 'aal2');
SELECT is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'rider-kyc'), 0,
  'an admin sees no KYC file without a grant');
SELECT results_eq($$SELECT id_photo_path, selfie_path FROM public.dash_open_kyc_photos(pg_temp.u(911))$$,
  $$VALUES ('00000000-0000-0000-0000-000000000911/id.jpg'::text, '00000000-0000-0000-0000-000000000911/s.jpg'::text)$$,
  'opening a rider''s photos returns the two paths');
SELECT is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'rider-kyc'
            AND name LIKE '00000000-0000-0000-0000-000000000911/%'), 2, 'during the grant the admin sees that rider''s files');
SELECT is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'rider-kyc'
            AND name NOT LIKE '00000000-0000-0000-0000-000000000911/%'), 0, 'but no other rider''s files');
SELECT pg_temp.claims(pg_temp.u(901), 'aal2');
SELECT is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'rider-kyc'
            AND name LIKE '00000000-0000-0000-0000-000000000911/%'), 0, 'one admin''s grant gives another admin nothing');
SELECT pg_temp.claims(pg_temp.u(902), 'aal1');
SELECT is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'rider-kyc'), 0,
  'a grant is useless without the authenticator step');
RESET ROLE;
SELECT pg_temp.server();
SELECT is(pg_temp.audit_by('view_kyc_photos', pg_temp.u(911)), pg_temp.u(902), 'each photo view is logged with the admin''s id');
UPDATE public.admin_kyc_grants SET expires_at = now() - interval '1 second';
SELECT pg_temp.claims(pg_temp.u(902), 'aal2');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'rider-kyc'), 0, 'after the grant expires, nothing');
RESET ROLE;
SELECT pg_temp.server();
SELECT is((SELECT (expires_at - now() BETWEEN interval '1 minute 55 seconds' AND interval '2 minutes 5 seconds')::text
             FROM (SELECT max(expires_at) AS expires_at FROM public.admin_kyc_grants) g), 'false',
  'the expired grant is past');
SET LOCAL ROLE authenticated;
SELECT pg_temp.claims(pg_temp.u(902), 'aal2');
SELECT public.dash_open_kyc_photos(pg_temp.u(912));
RESET ROLE;
SELECT pg_temp.server();
SELECT is((SELECT (expires_at - now() BETWEEN interval '1 minute 55 seconds' AND interval '2 minutes')::text
             FROM public.admin_kyc_grants WHERE rider_id = pg_temp.u(912)), 'true', 'a new grant lasts 2 minutes');

-- ---------------------------------------------------------------------------
-- Bank accounts: masked lists, logged reveals, not yourself
-- ---------------------------------------------------------------------------
INSERT INTO ids VALUES ('B911', pg_temp.acct(911)), ('B912', pg_temp.acct(912)), ('B901', pg_temp.acct(901));
SELECT pg_temp.claims(pg_temp.u(901), 'aal2');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.rider_bank_accounts WHERE rider_id <> auth.uid()), 0,
  'an admin cannot read other riders'' bank accounts from the table');
SELECT is((SELECT count(*)::integer FROM public.dash_list_bank_accounts('pending')), 3, 'the dashboard lists pending accounts');
SELECT is((SELECT count(*)::integer FROM public.dash_list_bank_accounts('pending') WHERE account_masked !~ '^••••[0-9]{4}$'), 0,
  'account numbers are masked to the last 4 digits');
SELECT is((SELECT count(*)::integer FROM public.dash_list_bank_accounts('pending') l
            WHERE to_jsonb(l)::text ~ '70000(00901|00911|00912)'), 0,
  'no full account number appears in the list');
SELECT is(public.dash_reveal_bank_account(pg_temp.id('B911')), '7000000911', 'a reveal returns the full number');
SELECT throws_ok($$SELECT public.dash_approve_bank_account(pg_temp.id('B901'), 'RIDER 901', NULL)$$, 'P0001',
  'You cannot review your own bank account', 'an admin cannot approve their own bank account (dashboard)');
SELECT throws_ok($$SELECT public.approve_rider_bank_account(pg_temp.id('B901'), 'RIDER 901', 'Someone', NULL)$$, 'P0001',
  'You cannot review your own bank account', 'nor through the older function');
SELECT lives_ok($$SELECT public.dash_approve_bank_account(pg_temp.id('B911'), 'RIDER 911', NULL)$$,
  'an admin approves another rider''s account');
RESET ROLE;
SELECT pg_temp.server();
SELECT is(pg_temp.audit_by('view_bank_account', pg_temp.id('B911')), pg_temp.u(901), 'each reveal is logged with the admin''s id');
SELECT is((pg_temp.acct_field(pg_temp.id('B911'), 'status') || ' ' || pg_temp.acct_field(pg_temp.id('B911'), 'recorded_by')),
  'verified Ade Admin (admin 0000)', 'the approval is recorded with the admin''s identity');
SELECT is(pg_temp.audits('approve_bank_account'), 1, 'and audited once, not twice');

-- The older function, called directly by a signed-in admin: the typed name is replaced.
SELECT pg_temp.claims(pg_temp.u(902), 'aal2');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.reject_rider_bank_account(pg_temp.id('B912'), 'Name does not match the ID', 'Somebody Else')$$,
  'an admin rejects through the older function');
RESET ROLE;
SELECT pg_temp.server();
SELECT is(pg_temp.acct_field(pg_temp.id('B912'), 'recorded_by'), 'Admin (admin 0000)',
  'a typed "recorded by" is replaced by the admin''s identity');
SELECT is(pg_temp.audit_by('reject_bank_account', pg_temp.id('B912')), pg_temp.u(902), 'the update trigger audits it with the admin''s id');

-- The same write from the SQL Editor (no login) is unchanged and not audited.
INSERT INTO public.rider_bank_accounts (rider_id, bank_name, account_number, account_name, name_match)
VALUES (pg_temp.u(912), 'Kuda', '7000099912', 'Rider 912', 'match');
INSERT INTO ids SELECT 'B912b', id FROM public.rider_bank_accounts WHERE account_number = '7000099912';
SELECT pg_temp.total_audits() AS before_editor \gset
SELECT public.approve_rider_bank_account(pg_temp.id('B912b'), 'RIDER 912', 'Editor Person', NULL);
SELECT is(pg_temp.acct_field(pg_temp.id('B912b'), 'recorded_by'), 'Editor Person', 'the SQL Editor keeps its typed "recorded by"');
SELECT is(pg_temp.total_audits(), :before_editor, 'and writes no audit row');

-- A rider replacing their own verified account never fires the trigger.
SELECT pg_temp.claims(pg_temp.u(912), 'aal1');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.submit_rider_bank_account('Palmpay', '7000088912', 'Rider 912')$$, 'a rider adds a new account');
RESET ROLE;
SELECT pg_temp.server();
SELECT is(pg_temp.total_audits(), :before_editor, 'a rider''s own bank-account changes are never audited');

-- ---------------------------------------------------------------------------
-- KYC decisions
-- ---------------------------------------------------------------------------
SELECT pg_temp.claims(pg_temp.u(901), 'aal2');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.dash_review_kyc(auth.uid(), 'approved', NULL)$$, 'P0001',
  'You cannot review your own verification', 'an admin cannot approve their own KYC (dashboard)');
SELECT throws_ok($$UPDATE public.rider_details SET kyc_status = 'approved' WHERE user_id = auth.uid()$$, 'P0001',
  'You cannot review your own verification', 'nor by updating the table');
SELECT throws_ok($$SELECT public.dash_review_kyc(pg_temp.u(911), 'rejected', '  ')$$, 'P0001',
  'Give the rider a reason', 'a rejection needs a reason');
SELECT lives_ok($$SELECT public.dash_review_kyc(pg_temp.u(911), 'approved', NULL)$$, 'an admin approves another rider');
SELECT lives_ok($$UPDATE public.rider_details SET kyc_status = 'rejected', rejection_reason = 'Blurry ID photo'
                   WHERE user_id = pg_temp.u(912)$$, 'an admin rejects by updating the table');
RESET ROLE;
SELECT pg_temp.server();
SELECT is(pg_temp.audit_by('approve_kyc', pg_temp.u(911)), pg_temp.u(901), 'the dashboard approval is audited with the admin''s id');
SELECT is(pg_temp.audit_by('reject_kyc', pg_temp.u(912)), pg_temp.u(901), 'the direct update is audited by the trigger');
SELECT is((SELECT reviewed_by FROM public.rider_details WHERE user_id = pg_temp.u(911)), pg_temp.u(901),
  'the existing reviewer stamp still works');
SELECT pg_temp.total_audits() AS before_resubmit \gset
SELECT pg_temp.claims(pg_temp.u(912), 'aal1');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$UPDATE public.rider_details SET kyc_status = 'pending' WHERE user_id = auth.uid()$$,
  'a rejected rider resubmits');
RESET ROLE;
SELECT pg_temp.server();
UPDATE public.rider_details SET kyc_status = 'approved' WHERE user_id = pg_temp.u(912);
SELECT is(pg_temp.total_audits(), :before_resubmit, 'a rider''s resubmission and a SQL Editor approval are not audited');

-- ---------------------------------------------------------------------------
-- Review flags, disputes, roles, settings
-- ---------------------------------------------------------------------------
INSERT INTO public.admin_review_flags (user_id, role, reason) VALUES
  (pg_temp.u(921), 'customer', 'late_cancels'), (pg_temp.u(901), 'customer', 'late_cancels');
INSERT INTO ids SELECT 'F' || right(user_id::text, 3), id FROM public.admin_review_flags;
SELECT pg_temp.claims(pg_temp.u(901), 'aal2');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.resolve_review_flag(pg_temp.id('F901'), 'Not me', 'Me')$$, 'P0001',
  'You cannot resolve a flag about yourself', 'an admin cannot resolve a flag about themselves');
SELECT lives_ok($$SELECT public.resolve_review_flag(pg_temp.id('F921'), 'Talked to the customer', 'Typed Name')$$,
  'an admin resolves a flag through the older function');
SELECT is((SELECT resolved_by FROM public.admin_review_flags WHERE id = pg_temp.id('F921')), 'Ade Admin (admin 0000)',
  'the resolver is the admin''s identity, not the typed name');
RESET ROLE;
SELECT pg_temp.server();
SELECT is(pg_temp.audit_by('resolve_review_flag', pg_temp.id('F921')), pg_temp.u(901), 'the flag resolution is audited');

INSERT INTO ids VALUES ('O1', pg_temp.make_order(921, 911, 'delivered', 'paid')), ('O901', pg_temp.make_order(901, 911, 'delivered', 'paid'));
INSERT INTO public.order_payment_disputes (order_id, raised_by, raised_as, reason)
VALUES (pg_temp.id('O1'), pg_temp.u(921), 'customer', 'other'), (pg_temp.id('O901'), pg_temp.u(901), 'customer', 'other');
INSERT INTO ids SELECT 'D' || CASE WHEN order_id = pg_temp.id('O1') THEN 'O1' ELSE 'O901' END, id FROM public.order_payment_disputes;
SELECT pg_temp.claims(pg_temp.u(902), 'aal2');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.resolve_payment_dispute(pg_temp.id('DO1'), 'not_paid', false, 'Bank shows nothing', 'Typed')$$,
  'an admin resolves a dispute through the older function');
SELECT is((SELECT resolved_by FROM public.order_payment_disputes WHERE id = pg_temp.id('DO1')), 'Admin (admin 0000)',
  'the dispute resolver is the admin''s identity');
RESET ROLE;
SELECT pg_temp.claims(pg_temp.u(901), 'aal2');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.dash_resolve_payment_dispute(pg_temp.id('DO901'), 'paid', false, 'x')$$, 'P0001',
  'You cannot act on your own order', 'an admin cannot resolve a dispute on their own order (dashboard)');
SELECT throws_ok($$SELECT public.resolve_payment_dispute(pg_temp.id('DO901'), 'paid', false, 'x', 'y')$$, 'P0001',
  'You cannot act on your own order', 'nor through the older function');
SELECT throws_ok($$SELECT public.dash_confirm_payment(pg_temp.id('O901'), 'x')$$, 'P0001',
  'You cannot act on your own order', 'an admin cannot confirm payment on their own order');
RESET ROLE;
SELECT pg_temp.server();
SELECT is(pg_temp.audit_by('resolve_dispute', pg_temp.id('DO1')), pg_temp.u(902), 'the dispute resolution is audited');

-- Roles
SELECT pg_temp.claims(pg_temp.u(901), 'aal2');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$UPDATE public.user_roles SET status = 'suspended', suspended_reason = 'x'
                    WHERE user_id = auth.uid() AND role = 'customer'$$, 'P0001',
  'You cannot change your own roles', 'an admin cannot change their own roles');
SELECT lives_ok($$UPDATE public.user_roles SET status = 'suspended', suspended_reason = 'Fraud check'
                   WHERE user_id = pg_temp.u(921) AND role = 'customer'$$, 'an admin suspends a customer');
RESET ROLE;
SELECT pg_temp.server();
SELECT is(pg_temp.audit_by('change_role', pg_temp.u(921)), pg_temp.u(901), 'the suspension is audited with the admin''s id');
SELECT pg_temp.total_audits() AS before_roles \gset
UPDATE public.user_roles SET status = 'active', suspended_reason = NULL WHERE user_id = pg_temp.u(921);
SELECT is(pg_temp.total_audits(), :before_roles, 'a SQL Editor role change is not audited');

-- Settings
SELECT pg_temp.claims(pg_temp.u(901), 'aal2');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.dash_update_settings('{"rating_window_days": 99}')$$, '23514', NULL,
  'settings outside their range are refused');
SELECT throws_ok($$SELECT public.dash_update_settings('{"id": 2}')$$, 'P0001', 'Unknown setting', 'only real settings can change');
SELECT throws_ok($$SELECT public.dash_update_settings('{"push_enabled": 1}')$$, 'P0001', 'Wrong type for a setting',
  'settings keep their type');
SELECT lives_ok($$SELECT public.dash_update_settings('{"rating_window_days": 10}')$$, 'an admin changes a setting');
SELECT lives_ok($$UPDATE public.app_settings SET dispute_window_days = 8$$, 'an admin changes a setting directly');
SELECT is((SELECT count(*)::integer FROM public.dash_settings_checks() WHERE definition ~ '>= .* AND .* <='),
  (SELECT count(*)::integer FROM pg_constraint WHERE conrelid = 'public.app_settings'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ~ '>= .* AND .* <='),
  'the dashboard can read every allowed range');
SELECT cmp_ok((SELECT count(*)::integer FROM public.dash_settings_checks() WHERE definition ~ '>= .* AND .* <='), '>=', 20,
  'there are ranges to read (more than 20 settings have one)');
RESET ROLE;
SELECT pg_temp.server();
SELECT is(pg_temp.audits('update_settings'), 2, 'both setting changes are audited once each');
SELECT is((SELECT details -> 'rating_window_days' ->> 'to' FROM public.admin_audit_log WHERE action = 'update_settings' ORDER BY id LIMIT 1),
  '10', 'the audit keeps the old and new value');
SELECT pg_temp.total_audits() AS before_settings \gset
UPDATE public.app_settings SET rating_window_days = 7, dispute_window_days = 7;
SELECT is(pg_temp.total_audits(), :before_settings, 'a SQL Editor settings change is not audited');

-- ---------------------------------------------------------------------------
-- INSERT triggers: commission, admin cancels; the ledger stays append-only
-- ---------------------------------------------------------------------------
INSERT INTO public.commission_cycles (rider_id, cycle_no, trips_required, reference_code)
SELECT r, 1, 4, 'TESTREF' || right(r::text, 3) FROM (VALUES (pg_temp.u(911)), (pg_temp.u(901))) v(r)
 WHERE NOT EXISTS (SELECT 1 FROM public.commission_cycles c WHERE c.rider_id = r);
CREATE FUNCTION pg_temp.ref(p_n integer) RETURNS text LANGUAGE sql SECURITY DEFINER AS
$$ SELECT reference_code FROM public.commission_cycles WHERE rider_id = pg_temp.u(p_n) ORDER BY cycle_no DESC LIMIT 1 $$;
GRANT EXECUTE ON FUNCTION pg_temp.ref(integer) TO authenticated;
SELECT pg_temp.claims(pg_temp.u(901), 'aal2');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.record_commission_payment(pg_temp.ref(901), 5000, 'TRF-OWN-1', now(), 'Me', 'Own')$$, 'P0001',
  'You cannot record or reverse your own commission', 'an admin cannot record their own commission payment');
SELECT throws_ok($$SELECT public.dash_record_commission_payment(pg_temp.ref(901), 5000, 'TRF-OWN-2', now(), 'Own')$$, 'P0001',
  'You cannot record or reverse your own commission', 'nor through the dashboard');
SELECT lives_ok($$SELECT public.record_commission_payment(pg_temp.ref(911), 5000, 'TRF-0001', now(), 'Typed Name', 'Cash deposit')$$,
  'an admin records a rider''s payment through the older function');
SELECT lives_ok($$SELECT public.dash_record_commission_payment(pg_temp.ref(911), 3000, 'TRF-0002', now(), 'Second part')$$,
  'and through the dashboard');
RESET ROLE;
SELECT pg_temp.server();
SELECT is((SELECT string_agg(recorded_by, ',' ORDER BY entry_no) FROM public.commission_entries
            WHERE rider_id = pg_temp.u(911) AND type = 'payment'), 'Ade Admin (admin 0000),Ade Admin (admin 0000)',
  'both payments carry the admin''s identity, not the typed name');
SELECT is(pg_temp.audits('record_commission_payment'), 2, 'each payment is audited once');
SELECT throws_ok($$UPDATE public.commission_entries SET amount_kobo = 1 WHERE rider_id = pg_temp.u(911)$$, 'P0001', NULL,
  'the commission ledger still refuses updates');
SELECT throws_ok($$DELETE FROM public.commission_entries WHERE rider_id = pg_temp.u(911)$$, 'P0001', NULL,
  'and deletes');
SELECT pg_temp.total_audits() AS before_editor_payment \gset
SELECT public.record_commission_payment(pg_temp.ref(911), 1000, 'TRF-0003', now(), 'Editor Person', 'Editor');
SELECT is((SELECT recorded_by FROM public.commission_entries WHERE bank_reference = 'TRF-0003'), 'Editor Person',
  'a SQL Editor payment keeps its typed name');
SELECT is(pg_temp.total_audits(), :before_editor_payment, 'and is not audited');

INSERT INTO ids VALUES ('O2', pg_temp.make_order(921, NULL, 'rider_requested', 'unpaid')),
                       ('O3', pg_temp.make_order(901, NULL, 'rider_requested', 'unpaid'));
SELECT pg_temp.claims(pg_temp.u(902), 'aal2');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.admin_cancel_order(pg_temp.id('O2'), 'customer', 'Customer phoned to cancel', 'Typed')$$,
  'an admin cancels through the older function');
RESET ROLE;
SELECT pg_temp.claims(pg_temp.u(901), 'aal2');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.admin_cancel_order(pg_temp.id('O3'), 'customer', 'Mine', 'Me')$$, 'P0001',
  'You cannot act on your own order', 'an admin cannot cancel their own order');
RESET ROLE;
SELECT pg_temp.server();
SELECT is((SELECT recorded_by FROM public.cancellation_events WHERE order_id = pg_temp.id('O2')), 'Admin (admin 0000)',
  'the cancellation carries the admin''s identity');
SELECT is(pg_temp.audit_by('admin_cancel', pg_temp.id('O2')), pg_temp.u(902), 'the cancellation is audited');

-- ---------------------------------------------------------------------------
-- Sign-in gate: only the dashboard server (gate key) learns anything
-- ---------------------------------------------------------------------------
SELECT is(public.dash_signin_gate(repeat('k', 40), '2348000000901', repeat('a', 64), 'request'), false,
  'until the gate key is in Vault, nobody can sign in');
SELECT vault.create_secret(repeat('k', 40), 'dash_gate_key');
SET LOCAL ROLE anon;
SELECT is(public.dash_signin_gate('wrong-key-wrong-key-wrong-key-wrong', '2348000000901', repeat('a', 64), 'request'), false,
  'with the wrong key an admin''s number gets false');
SELECT is(public.dash_signin_gate(NULL, '2348000000921', repeat('a', 64), 'request'), false,
  'and so does a customer''s: a signed-out caller learns nothing');
SELECT lives_ok($$SELECT public.dash_signin_failed('wrong-key-wrong-key-wrong-key-wrong', '2348000000901', repeat('a', 64))$$,
  'a wrong-key failure report is accepted silently');
SELECT throws_ok($$SELECT count(*) FROM public.admin_signin_attempts$$, '42501', NULL, 'the attempts table cannot be read');
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM public.admin_signin_attempts), 0, 'calls without the key write nothing');

SELECT is(public.dash_signin_gate(repeat('k', 40), '2348000000901', repeat('a', 64), 'request'), true,
  'with the key, an admin''s number gets a code');
SELECT is(public.dash_signin_gate(repeat('k', 40), '2348000000921', repeat('a', 64), 'request'), false,
  'a customer''s number does not');
SELECT public.dash_signin_gate(repeat('k', 40), '2348000000901', repeat('a', 64), 'request') FROM generate_series(1, 4);
SELECT is(public.dash_signin_gate(repeat('k', 40), '2348000000901', repeat('a', 64), 'request'), false,
  'a 6th code request from the same network is refused');
SELECT is(public.dash_signin_gate(repeat('k', 40), '2348000000901', repeat('b', 64), 'request'), true,
  'the admin can still get a code from another network');
SELECT public.dash_signin_failed(repeat('k', 40), '2348000000901', repeat('c', 64)) FROM generate_series(1, 5);
SELECT is(public.dash_signin_gate(repeat('k', 40), '2348000000901', repeat('c', 64), 'verify'), false,
  'after 5 wrong codes from one network, that network cannot check codes');
SELECT is(public.dash_signin_gate(repeat('k', 40), '2348000000901', repeat('d', 64), 'verify'), true,
  'the real admin on another network is not locked out');
SELECT public.dash_signin_failed(repeat('k', 40), '2348000000901', md5(n::text) || md5(n::text || 'x'))
  FROM generate_series(1, 10) AS n;
SELECT is(public.dash_signin_gate(repeat('k', 40), '2348000000901', repeat('d', 64), 'verify'), false,
  'after 15 wrong codes from anywhere, the admin is locked for 15 minutes');
DELETE FROM public.admin_signin_attempts WHERE admin_user_id = pg_temp.u(901);
SELECT is(public.dash_signin_gate(repeat('k', 40), '2348000000901', repeat('d', 64), 'verify'), true,
  'the SQL Editor unlocks the admin at once');

-- ---------------------------------------------------------------------------
-- Privileges and settings of the new functions
-- ---------------------------------------------------------------------------
SELECT is((SELECT count(*)::integer FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
            AND (p.proname LIKE 'dash\_%' OR p.proname LIKE 'admin\_stamp\_%'
                 OR p.proname IN ('admin_identity', 'signed_in_admin', 'write_admin_audit', 'admin_has_kyc_grant',
                                  'admin_decision_applies', 'order_party', 'is_admin'))
            AND p.proname <> 'dash_audited'
            AND NOT (p.prosecdef AND p.proconfig @> ARRAY['search_path=""'])), 0,
  'every new function is SECURITY DEFINER with an empty search_path');
SELECT is((SELECT count(*)::integer FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
            AND p.proname LIKE 'dash\_%' AND p.proname NOT IN ('dash_signin_gate', 'dash_signin_failed')
            AND has_function_privilege('anon', p.oid, 'EXECUTE')), 0,
  'signed-out users can run only the two sign-in functions');
SELECT is((SELECT count(*)::integer FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
            AND p.proname IN ('admin_identity', 'signed_in_admin', 'write_admin_audit', 'dash_guard', 'dash_gate_key_ok',
                              'dash_signin_admin_id', 'dash_signin_count', 'admin_decision_applies', 'order_party',
                              'dash_not_own_order', 'dash_bank_account_rider', 'dash_audited')
            AND has_function_privilege('authenticated', p.oid, 'EXECUTE')), 0,
  'internal helpers cannot be called by signed-in users');
SELECT is((SELECT count(*)::integer FROM pg_proc
            WHERE proname IN ('dash_signin_gate', 'dash_signin_failed', 'dash_review_kyc', 'dash_reveal_bank_account')
              AND prosrc ~ 'RAISE EXCEPTION ''[^'']*[0-9]'), 0, 'dashboard error messages contain no numbers');

SELECT * FROM finish();
ROLLBACK;
