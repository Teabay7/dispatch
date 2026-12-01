-- Order history and ratings: the rating window setting, only the order's customer rates
-- the rider and only after a successful delivery (delivered, paid, within the window),
-- one rating per order, score and comment rules, who can read ratings, the rider's
-- average from 3 ratings, suspended customers, no direct writes, history indexes and
-- visibility, and function privileges.
-- Run locally with: supabase db start && supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(48);

-- ---------------------------------------------------------------------------
-- Fixtures (server context)
--   C1, C2 = customers 801, 802     A = admin 803     R1, R2 = riders 41, 42
-- ---------------------------------------------------------------------------
CREATE FUNCTION pg_temp.u(n integer) RETURNS uuid LANGUAGE sql AS
$$ SELECT ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

CREATE FUNCTION pg_temp.claims(p uuid) RETURNS text LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;

CREATE FUNCTION pg_temp.server() RETURNS text LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims', '{}', true) $$;

CREATE FUNCTION pg_temp.make_rider(p_n integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE id uuid := pg_temp.u(p_n);
BEGIN
  INSERT INTO auth.users (id, phone) VALUES (id, '2348000' || lpad(p_n::text, 6, '0'));
  INSERT INTO public.user_roles (user_id, role) VALUES (id, 'rider');
  INSERT INTO public.rider_details (user_id, full_name, bike_make_model, bike_colour, plate_number,
                                    id_photo_path, selfie_path, kyc_status)
  VALUES (id, 'Rider ' || p_n, 'Bajaj Boxer', 'Red', 'EDE-' || p_n, 'x/id.jpg', 'x/s.jpg', 'approved');
END $$;

-- An order for this customer and rider that has ended in the given way.
CREATE FUNCTION pg_temp.ended(p_customer integer, p_rider integer, p_status public.order_status,
                              p_payment public.payment_status, p_delivered_ago interval)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE new_id uuid;
BEGIN
  INSERT INTO public.orders (customer_id, rider_id, status, payment_status, pickup_address, pickup_lat, pickup_lng,
                             dropoff_address, dropoff_lat, dropoff_lng, price_kobo, commission_kobo,
                             distance_m, distance_source, accepted_at, picked_up_at, delivered_at)
  VALUES (pg_temp.u(p_customer), pg_temp.u(p_rider), p_status, p_payment, 'TEST pickup, Ede', 7.7350, 4.4360,
          'TEST drop-off, Ede', 7.7450, 4.4450, 205000, 30750, 2350, 'routes', now(), now(),
          CASE WHEN p_delivered_ago IS NULL THEN NULL ELSE now() - p_delivered_ago END)
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;

INSERT INTO auth.users (id, phone) VALUES
  (pg_temp.u(801), '2348000000801'), (pg_temp.u(802), '2348000000802'), (pg_temp.u(803), '2348000000803');
INSERT INTO public.user_roles (user_id, role) VALUES
  (pg_temp.u(801), 'customer'), (pg_temp.u(802), 'customer'), (pg_temp.u(803), 'admin');
SELECT pg_temp.make_rider(41);
SELECT pg_temp.make_rider(42);

CREATE TEMP TABLE ids (name text PRIMARY KEY, id uuid);
GRANT SELECT ON ids TO authenticated;
CREATE FUNCTION pg_temp.id(p text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM ids WHERE name = p $$;

INSERT INTO ids VALUES
  ('OK1',     pg_temp.ended(801, 41, 'delivered', 'paid', interval '1 hour')),
  ('OK2',     pg_temp.ended(801, 41, 'delivered', 'paid', interval '2 days')),
  ('OK3',     pg_temp.ended(802, 41, 'delivered', 'paid', interval '3 days')),
  ('OLD',     pg_temp.ended(801, 41, 'delivered', 'paid', interval '8 days')),
  ('NODATE',  pg_temp.ended(801, 41, 'delivered', 'paid', NULL)),
  ('UNPAID',  pg_temp.ended(801, 42, 'delivered', 'failed', interval '1 hour')),
  ('REFUSED', pg_temp.ended(801, 42, 'payment_failed', 'failed', NULL)),
  ('ONWAY',   pg_temp.ended(801, 42, 'picked_up', 'awaiting_payment', NULL)),
  ('C2SUSP',  pg_temp.ended(802, 42, 'delivered', 'paid', interval '1 hour'));

CREATE TEMP TABLE ledger_before AS SELECT count(*) AS n FROM public.commission_entries;
GRANT SELECT ON ledger_before TO authenticated;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
SELECT is((SELECT rating_window_days FROM public.app_settings), 7, 'ratings are open for 7 days by default');
SELECT throws_ok($$UPDATE public.app_settings SET rating_window_days = 0$$, '23514', NULL,
  'the rating window must be at least 1 day');
SELECT throws_ok($$UPDATE public.app_settings SET rating_window_days = 31$$, '23514', NULL,
  'the rating window must be at most 30 days');

-- ---------------------------------------------------------------------------
-- Who can rate, and when
-- ---------------------------------------------------------------------------
SELECT pg_temp.claims(pg_temp.u(802));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('OK1'), 5)$$, 'P0001', 'Order not found',
  'another customer cannot rate the order');
RESET ROLE;

SELECT pg_temp.claims(pg_temp.u(41));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('OK1'), 5)$$, 'P0001', 'Order not found',
  'the rider cannot rate (only customers rate riders)');
SELECT throws_ok($$SELECT * FROM public.get_order_rating(pg_temp.id('OK1'))$$, 'P0001', 'Order not found',
  'the rider cannot read the order''s rating');
RESET ROLE;

SELECT pg_temp.claims(pg_temp.u(801));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('ONWAY'), 5)$$, 'P0001',
  'You can rate a rider only after a successful delivery, for a few days',
  'an order still on the way cannot be rated');
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('UNPAID'), 5)$$, 'P0001',
  'You can rate a rider only after a successful delivery, for a few days',
  'a delivered order whose payment was found not paid cannot be rated');
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('REFUSED'), 5)$$, 'P0001',
  'You can rate a rider only after a successful delivery, for a few days',
  'an unpaid, undelivered order cannot be rated');
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('OLD'), 5)$$, 'P0001',
  'You can rate a rider only after a successful delivery, for a few days',
  'an order delivered 8 days ago is outside the 7-day window');
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('NODATE'), 5)$$, 'P0001',
  'You can rate a rider only after a successful delivery, for a few days',
  'an order without a delivery time cannot be rated');

SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('OK1'), 0)$$, 'P0001', 'Choose from one to five stars',
  'a score of 0 is refused');
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('OK1'), 6)$$, 'P0001', 'Choose from one to five stars',
  'a score of 6 is refused');
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('OK1'), NULL)$$, 'P0001', 'Choose from one to five stars',
  'a missing score is refused');
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('OK1'), 4, repeat('a', 201))$$, 'P0001',
  'Keep the comment shorter', 'a comment over 200 characters is refused');
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('OK1'), 4, 'call me on 0803 123 4567')$$, 'P0001',
  'Do not put phone or account numbers in the comment',
  'a phone number typed with spaces is refused');
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('OK1'), 4, 'acct 012.345.6789')$$, 'P0001',
  'Do not put phone or account numbers in the comment',
  'an account number typed with dots is refused');

SELECT results_eq(
  $$SELECT score, comment, can_rate FROM public.get_order_rating(pg_temp.id('OK1'))$$,
  $$VALUES (NULL::integer, NULL::text, true)$$,
  'before rating: no rating yet, and the customer can rate'
);
SELECT is((SELECT can_rate FROM public.get_order_rating(pg_temp.id('OLD'))), false,
  'outside the window the customer is told they can no longer rate');

SELECT lives_ok($$SELECT public.rate_order(pg_temp.id('OK1'), 5, '  Fast   and polite,  ring 2 times  ')$$,
  'the customer rates the rider after a successful delivery');
SELECT results_eq(
  $$SELECT score, comment, can_rate FROM public.get_order_rating(pg_temp.id('OK1'))$$,
  $$VALUES (5, 'Fast and polite, ring 2 times'::text, false)$$,
  'after rating: the rating shows (spaces tidied) and cannot be given again'
);
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('OK1'), 1)$$, 'P0001',
  'You have already rated this delivery', 'a second rating on the same order is refused');
SELECT lives_ok($$SELECT public.rate_order(pg_temp.id('OK2'), 4, '   ')$$,
  'a blank comment is allowed');
RESET ROLE;

SELECT is(
  (SELECT to_id || ' ' || from_id || ' ' || score FROM public.ratings WHERE order_id = pg_temp.id('OK1')),
  pg_temp.u(41) || ' ' || pg_temp.u(801) || ' 5',
  'the rating goes from the customer to the order''s rider'
);
SELECT is((SELECT comment FROM public.ratings WHERE order_id = pg_temp.id('OK2')), NULL,
  'a blank comment is stored as no comment');

-- The window is a setting: widen it and the 8-day-old order opens again.
UPDATE public.app_settings SET rating_window_days = 10;
SELECT pg_temp.claims(pg_temp.u(801));
SET LOCAL ROLE authenticated;
SELECT is((SELECT can_rate FROM public.get_order_rating(pg_temp.id('OLD'))), true,
  'a wider window lets an older delivery be rated');
RESET ROLE;
UPDATE public.app_settings SET rating_window_days = 7;

-- ---------------------------------------------------------------------------
-- The rider's average, from 3 ratings
-- ---------------------------------------------------------------------------
SELECT pg_temp.claims(pg_temp.u(41));
SET LOCAL ROLE authenticated;
SELECT results_eq($$SELECT average, rating_count FROM public.get_my_rider_rating()$$,
  $$VALUES (NULL::numeric, 2)$$, 'with 2 ratings the rider sees the count but no average');
RESET ROLE;

SELECT pg_temp.claims(pg_temp.u(802));
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.rate_order(pg_temp.id('OK3'), 4)$$, 'a second customer rates the same rider');
RESET ROLE;

SELECT pg_temp.claims(pg_temp.u(41));
SET LOCAL ROLE authenticated;
SELECT results_eq($$SELECT average, rating_count FROM public.get_my_rider_rating()$$,
  $$VALUES (4.3::numeric, 3)$$, 'with 3 ratings (5, 4, 4) the rider sees 4.3 from 3');
SELECT is((SELECT count(*)::integer FROM public.ratings), 0,
  'the rider cannot read single ratings');
RESET ROLE;

SELECT pg_temp.claims(pg_temp.u(42));
SET LOCAL ROLE authenticated;
SELECT results_eq($$SELECT average, rating_count FROM public.get_my_rider_rating()$$,
  $$VALUES (NULL::numeric, 0)$$, 'a rider with no ratings sees 0 and no average');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- Who can read ratings; no direct writes
-- ---------------------------------------------------------------------------
SELECT pg_temp.claims(pg_temp.u(801));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.ratings), 2, 'a customer reads only the ratings they gave');
SELECT throws_ok(
  $$INSERT INTO public.ratings (order_id, from_id, to_id, score) VALUES (pg_temp.id('OLD'), pg_temp.u(801), pg_temp.u(41), 5)$$,
  '42501', NULL, 'customers cannot insert ratings directly');
SELECT throws_ok($$UPDATE public.ratings SET score = 1$$, '42501', NULL, 'customers cannot change a rating');
SELECT throws_ok($$DELETE FROM public.ratings$$, '42501', NULL, 'customers cannot delete a rating');
RESET ROLE;

SELECT pg_temp.claims(pg_temp.u(803));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.ratings), 3, 'an admin reads every rating');
RESET ROLE;

-- Table rules hold even for writes from the server or the SQL Editor.
SELECT throws_ok(
  $$INSERT INTO public.ratings (order_id, from_id, to_id, score) VALUES (pg_temp.id('OK1'), pg_temp.u(802), pg_temp.u(41), 3)$$,
  '23505', NULL, 'an order can have only one rating');
SELECT throws_ok(
  $$INSERT INTO public.ratings (order_id, from_id, to_id, score, comment) VALUES (pg_temp.id('OLD'), pg_temp.u(801), pg_temp.u(41), 3, '08031234567')$$,
  '23514', NULL, 'a stored comment can never hold a phone or account number');

-- ---------------------------------------------------------------------------
-- Suspended customers
-- ---------------------------------------------------------------------------
UPDATE public.user_roles SET status = 'suspended', suspended_reason = 'test' WHERE user_id = pg_temp.u(802) AND role = 'customer';
SELECT pg_temp.claims(pg_temp.u(802));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.rate_order(pg_temp.id('C2SUSP'), 1)$$, 'P0001',
  'Your customer account cannot rate riders right now', 'a suspended customer cannot rate');
SELECT is((SELECT can_rate FROM public.get_order_rating(pg_temp.id('C2SUSP'))), false,
  'a suspended customer is told they cannot rate');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- History
-- ---------------------------------------------------------------------------
SELECT has_index('public', 'orders', 'orders_customer_created_idx', 'customer history has a newest-first index');
SELECT has_index('public', 'orders', 'orders_rider_created_idx', 'rider history has a newest-first index');

SELECT pg_temp.claims(pg_temp.u(42));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.orders), 4, 'a rider''s history lists only their own jobs');
RESET ROLE;
SELECT pg_temp.claims(pg_temp.u(802));
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::integer FROM public.orders), 2, 'a customer''s history lists only their own orders');
RESET ROLE;

-- ---------------------------------------------------------------------------
-- No money, no leaks, privileges
-- ---------------------------------------------------------------------------
SELECT is((SELECT count(*) FROM public.commission_entries), (SELECT n FROM ledger_before),
  'rating never touches the commission ledger');

SELECT is(
  (SELECT count(*)::integer FROM pg_proc
    WHERE proname IN ('rate_order', 'get_order_rating', 'get_my_rider_rating', 'can_rate_order')
      AND prosrc ~ 'RAISE EXCEPTION ''[^'']*[0-9]'),
  0, 'rating error messages contain no numbers');

SELECT ok(NOT has_function_privilege('anon', 'public.rate_order(uuid, integer, text)', 'EXECUTE'),
  'signed-out users cannot rate');
SELECT ok(NOT has_function_privilege('authenticated', 'public.can_rate_order(public.orders)', 'EXECUTE'),
  'the rating check helper is not callable by clients');

SELECT * FROM finish();
ROLLBACK;
