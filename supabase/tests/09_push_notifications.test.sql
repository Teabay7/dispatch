-- Push notifications: settings (kill switch, hourly cap), device tokens, one outbox row
-- per event with no duplicates, wording without names, addresses or long numbers, a
-- broken push path never blocks an order, offer or commission change, the sender's
-- claim and result recording (retries, dead devices, expiry, idempotency), the history
-- purge, and function privileges.
-- Run locally with: supabase db start && supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(73);

-- ---------------------------------------------------------------------------
-- Fixtures (server context)
--   C1, C2 = customers 701, 702     R1..R3 = riders 51..53
-- ---------------------------------------------------------------------------
CREATE FUNCTION pg_temp.u(n integer) RETURNS uuid LANGUAGE sql AS
$$ SELECT ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

CREATE FUNCTION pg_temp.claims(p uuid) RETURNS text LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;

CREATE FUNCTION pg_temp.make_rider(p_n integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE id uuid := pg_temp.u(p_n);
BEGIN
  INSERT INTO auth.users (id, phone) VALUES (id, '2348000' || lpad(p_n::text, 6, '0'));
  INSERT INTO public.user_roles (user_id, role) VALUES (id, 'rider');
  INSERT INTO public.rider_details (user_id, full_name, bike_make_model, bike_colour, plate_number,
                                    id_photo_path, selfie_path, kyc_status)
  VALUES (id, 'Rider Fiftyone', 'Bajaj Boxer', 'Red', 'EDE-' || p_n, 'x/id.jpg', 'x/s.jpg', 'approved');
END $$;

-- An order searching for a rider.
CREATE FUNCTION pg_temp.order_for(p_customer integer) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE new_id uuid;
BEGIN
  INSERT INTO public.orders (customer_id, status, pickup_address, pickup_lat, pickup_lng,
                             dropoff_address, dropoff_lat, dropoff_lng, price_kobo, commission_kobo,
                             distance_m, distance_source, dispatch_round)
  VALUES (pg_temp.u(p_customer), 'rider_requested', 'TEST pickup Okafor Street, Ede', 7.7350, 4.4360,
          'TEST drop-off Adeyemi Close, Ede', 7.7450, 4.4450, 205000, 30750, 2350, 'routes', 1)
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;

CREATE FUNCTION pg_temp.kinds(p_order uuid) RETURNS text LANGUAGE sql AS
$$ SELECT coalesce(string_agg(kind || '>' || role, ',' ORDER BY kind), '')
     FROM public.push_notifications WHERE order_id = p_order $$;

CREATE FUNCTION pg_temp.token(p_n integer) RETURNS text LANGUAGE sql AS
$$ SELECT 'ExponentPushToken[test-device-' || p_n || '-abcdefghij]' $$;

INSERT INTO auth.users (id, phone) VALUES (pg_temp.u(701), '2348000000701'), (pg_temp.u(702), '2348000000702');
INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.u(701), 'customer'), (pg_temp.u(702), 'customer');
SELECT pg_temp.make_rider(n) FROM generate_series(51, 54) AS n;

CREATE TEMP TABLE ids (name text PRIMARY KEY, id uuid);
GRANT SELECT ON ids TO authenticated, service_role;
CREATE FUNCTION pg_temp.id(p text) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM ids WHERE name = p $$;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
SELECT is((SELECT push_enabled::text || ' ' || push_hourly_cap_per_user FROM public.app_settings), 'true 60',
  'push is on by default, capped at 60 per user per hour');
SELECT throws_ok($$UPDATE public.app_settings SET push_hourly_cap_per_user = 9$$, '23514', NULL,
  'the hourly cap must be at least 10');
SELECT throws_ok($$UPDATE public.app_settings SET push_hourly_cap_per_user = 501$$, '23514', NULL,
  'the hourly cap must be at most 500');

-- ---------------------------------------------------------------------------
-- Device tokens
-- ---------------------------------------------------------------------------
SELECT pg_temp.claims(pg_temp.u(701));
SET LOCAL ROLE authenticated;
SELECT lives_ok($$SELECT public.register_push_token(pg_temp.token(1), 'android')$$, 'a customer registers their phone');
SELECT lives_ok($$SELECT public.register_push_token(pg_temp.token(1), 'android')$$, 'registering again is harmless');
SELECT throws_ok($$SELECT public.register_push_token('not-a-token', 'android')$$, 'P0001',
  'This phone could not be set up for notifications', 'a malformed token is refused');
SELECT throws_ok($$SELECT public.register_push_token(pg_temp.token(2), 'windows')$$, 'P0001',
  'This phone could not be set up for notifications', 'an unknown platform is refused');
SELECT throws_ok($$SELECT * FROM public.push_tokens$$, '42501', NULL, 'clients cannot read tokens');
SELECT throws_ok($$SELECT * FROM public.push_notifications$$, '42501', NULL, 'clients cannot read the outbox');
SELECT throws_ok($$SELECT * FROM public.push_errors$$, '42501', NULL, 'clients cannot read push errors');
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM public.push_tokens WHERE user_id = pg_temp.u(701)), 1,
  'one row per device');

-- The same phone signs in to another account: the token moves.
SELECT pg_temp.claims(pg_temp.u(702));
SET LOCAL ROLE authenticated;
SELECT public.register_push_token(pg_temp.token(1), 'android');
RESET ROLE;
SELECT is((SELECT user_id FROM public.push_tokens WHERE token = pg_temp.token(1)), pg_temp.u(702),
  'a device that signs in to another account moves to it');

-- Unregistering someone else's token does nothing; your own removes it.
SELECT pg_temp.claims(pg_temp.u(701));
SET LOCAL ROLE authenticated;
SELECT public.unregister_push_token(pg_temp.token(1));
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM public.push_tokens WHERE token = pg_temp.token(1)), 1,
  'another account cannot remove a token');
SELECT pg_temp.claims(pg_temp.u(702));
SET LOCAL ROLE authenticated;
SELECT public.unregister_push_token(pg_temp.token(1));
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM public.push_tokens WHERE token = pg_temp.token(1)), 0,
  'sign-out removes the phone''s token');

-- At most 5 devices per account.
SELECT pg_temp.claims(pg_temp.u(702));
SET LOCAL ROLE authenticated;
SELECT public.register_push_token(pg_temp.token(n), 'android') FROM generate_series(10, 16) AS n;
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM public.push_tokens WHERE user_id = pg_temp.u(702)), 5,
  'an account keeps at most 5 devices');
DELETE FROM public.push_tokens;

-- ---------------------------------------------------------------------------
-- One notification per event
-- ---------------------------------------------------------------------------
INSERT INTO ids VALUES ('A', pg_temp.order_for(701));
SELECT pg_temp.claims(NULL);

INSERT INTO public.dispatch_offers (order_id, round_no, attempt_no, rider_id, distance_to_pickup_m, expires_at)
VALUES (pg_temp.id('A'), 1, 1, pg_temp.u(51), 1234, now() + interval '30 seconds');
SELECT results_eq(
  $$SELECT user_id, role, title, body FROM public.push_notifications WHERE kind = 'new_offer'$$,
  $$VALUES (pg_temp.u(51), 'rider'::text, 'New delivery request'::text,
            '1.2 km to pickup, ₦2,050. Open the app to accept.'::text)$$,
  'a new offer notifies the rider with distance and price only'
);
SELECT is((SELECT expires_at FROM public.push_notifications WHERE kind = 'new_offer'),
          (SELECT expires_at FROM public.dispatch_offers WHERE order_id = pg_temp.id('A')),
  'an offer notification expires with the offer');

UPDATE public.dispatch_offers SET status = 'accepted', responded_at = now() WHERE order_id = pg_temp.id('A');
UPDATE public.orders SET status = 'accepted', rider_id = pg_temp.u(51), accepted_at = now() WHERE id = pg_temp.id('A');
SELECT is(pg_temp.kinds(pg_temp.id('A')), 'new_offer>rider,rider_found>customer', 'accepting notifies the customer');

UPDATE public.orders SET status = 'picked_up', picked_up_at = now() WHERE id = pg_temp.id('A');
UPDATE public.orders SET arrived_dropoff_at = now(), payment_status = 'awaiting_payment' WHERE id = pg_temp.id('A');
SELECT is((SELECT body FROM public.push_notifications WHERE order_id = pg_temp.id('A') AND kind = 'pay_now'),
  'Pay ₦2,050 to the rider''s account shown in the app.', 'arrival at the drop-off asks the customer to pay');

UPDATE public.orders SET customer_reported_paid_at = now() WHERE id = pg_temp.id('A');
SELECT is((SELECT user_id FROM public.push_notifications WHERE order_id = pg_temp.id('A') AND kind = 'customer_paid'),
  pg_temp.u(51), '"I''ve paid" notifies the rider');

UPDATE public.orders SET payment_status = 'paid', payment_confirmed_at = now(), payment_confirmed_by = 'rider'
 WHERE id = pg_temp.id('A');
UPDATE public.orders SET status = 'delivered', delivered_at = now() WHERE id = pg_temp.id('A');
SELECT is(pg_temp.kinds(pg_temp.id('A')),
  'customer_paid>rider,delivered>customer,new_offer>rider,pay_now>customer,picked_up>customer,pin_ready>customer,rider_found>customer',
  'a full delivery sends each notification once, to the right person');
SELECT is((SELECT count(*)::integer FROM public.push_notifications
            WHERE order_id = pg_temp.id('A') AND kind = 'admin_confirmed'), 0,
  'a rider''s own confirmation does not send "confirmed by Dispatch"');

-- The same change again sends nothing new.
UPDATE public.orders SET arrived_dropoff_at = arrived_dropoff_at WHERE id = pg_temp.id('A');
UPDATE public.orders SET status = 'completed' WHERE id = pg_temp.id('A');
SELECT is((SELECT count(*)::integer FROM public.push_notifications WHERE order_id = pg_temp.id('A')), 7,
  'repeated or follow-on changes do not repeat a notification');

-- Rider cancels before pickup; customer cancels an accepted job.
INSERT INTO ids VALUES ('B', pg_temp.order_for(701));
UPDATE public.orders SET status = 'accepted', rider_id = pg_temp.u(52), accepted_at = now() WHERE id = pg_temp.id('B');
UPDATE public.orders SET status = 'rider_requested', rider_id = NULL, accepted_at = NULL WHERE id = pg_temp.id('B');
SELECT is((SELECT title FROM public.push_notifications WHERE order_id = pg_temp.id('B') AND kind = 'rider_cancelled'),
  'Finding another rider', 'a rider cancelling before pickup tells the customer');
UPDATE public.orders SET status = 'accepted', rider_id = pg_temp.u(53), accepted_at = now() WHERE id = pg_temp.id('B');
UPDATE public.orders SET status = 'cancelled_by_customer' WHERE id = pg_temp.id('B');
SELECT is((SELECT user_id FROM public.push_notifications WHERE order_id = pg_temp.id('B') AND kind = 'job_cancelled'),
  pg_temp.u(53), 'a customer cancelling tells the assigned rider');
SELECT is((SELECT count(*)::integer FROM public.push_notifications WHERE order_id = pg_temp.id('B') AND kind = 'rider_found'), 2,
  'each rider who accepts is announced once');

-- No rider found: once per search round.
INSERT INTO ids VALUES ('C', pg_temp.order_for(702));
UPDATE public.orders SET status = 'no_rider_found' WHERE id = pg_temp.id('C');
UPDATE public.orders SET status = 'rider_requested' WHERE id = pg_temp.id('C');
UPDATE public.orders SET status = 'no_rider_found' WHERE id = pg_temp.id('C');
SELECT is((SELECT count(*)::integer FROM public.push_notifications WHERE order_id = pg_temp.id('C')), 1,
  'no rider found is sent once per search round');
UPDATE public.orders SET status = 'rider_requested', dispatch_round = 2 WHERE id = pg_temp.id('C');
UPDATE public.orders SET status = 'no_rider_found' WHERE id = pg_temp.id('C');
SELECT is((SELECT count(*)::integer FROM public.push_notifications WHERE order_id = pg_temp.id('C')), 2,
  'a new search round can say so again');

-- Marked unpaid; admin confirms afterwards.
INSERT INTO ids VALUES ('D', pg_temp.order_for(702));
UPDATE public.orders SET status = 'accepted', rider_id = pg_temp.u(52), accepted_at = now() WHERE id = pg_temp.id('D');
UPDATE public.orders SET status = 'picked_up', picked_up_at = now() WHERE id = pg_temp.id('D');
UPDATE public.orders SET status = 'payment_failed', payment_status = 'failed', payment_failed_at = now() WHERE id = pg_temp.id('D');
UPDATE public.orders SET payment_status = 'paid', payment_confirmed_at = now(), payment_confirmed_by = 'admin'
 WHERE id = pg_temp.id('D');
SELECT is(pg_temp.kinds(pg_temp.id('D')),
  'admin_confirmed>rider,marked_unpaid>customer,picked_up>customer,rider_found>customer',
  'marked unpaid tells the customer; an admin confirmation tells the rider (and no PIN, nothing to hand over)');

-- Commission due.
INSERT INTO public.commission_cycles (rider_id, cycle_no, trips_required, trip_count, reference_code)
VALUES (pg_temp.u(53), 1, 4, 4, 'TESTREF1');
UPDATE public.commission_cycles SET status = 'due', due_at = now() WHERE rider_id = pg_temp.u(53);
SELECT results_eq(
  $$SELECT user_id, role, title FROM public.push_notifications WHERE kind = 'commission_due'$$,
  $$VALUES (pg_temp.u(53), 'rider'::text, 'Commission due'::text)$$,
  'a due commission cycle tells the rider they are offline');

-- ---------------------------------------------------------------------------
-- Wording: no names, addresses or long numbers
-- ---------------------------------------------------------------------------
SELECT is((SELECT count(*)::integer FROM public.push_notifications
            WHERE regexp_replace(title || ' ' || body, '[\s.-]', '', 'g') ~ '[0-9]{7,}'), 0,
  'no notification holds 7 or more digits in a row');
SELECT is((SELECT count(*)::integer FROM public.push_notifications
            WHERE (title || ' ' || body) ~* '(okafor|adeyemi|fiftyone|street|close|\mede\M|EDE-)'), 0,
  'no notification holds an address, a name or a plate');
SELECT is((SELECT count(*)::integer FROM pg_proc p
            WHERE p.proname IN ('push_on_order_change', 'push_on_new_offer', 'push_on_commission_due')
              AND p.prosrc ~* '(full_name|_address|phone|account_number|receiver_name|plate_number)'), 0,
  'the notification triggers never read names, addresses, phones, accounts or plates');
SELECT throws_ok(
  $$INSERT INTO public.push_notifications (user_id, role, kind, dedupe_key, title, body, expires_at)
    VALUES (pg_temp.u(701), 'customer', 'delivered', 'x1', 'Delivered', 'Call 0803 123 4567', now() + interval '1 hour')$$,
  '23514', NULL, 'the outbox refuses a phone number in the text');
SELECT is(public.push_naira(205000) || ' ' || public.push_naira(100000050) || ' ' || public.push_distance(850)
          || ' ' || public.push_distance(12345), '₦2,050 ₦1,000,000.50 850 m 12.3 km', 'amounts and distances are formatted');

-- ---------------------------------------------------------------------------
-- A broken push path never blocks the change that caused it
-- ---------------------------------------------------------------------------
ALTER TABLE public.push_notifications ADD CONSTRAINT test_break_push CHECK (false) NOT VALID;
INSERT INTO ids VALUES ('E', pg_temp.order_for(701));
SELECT lives_ok($$UPDATE public.orders SET status = 'accepted', rider_id = pg_temp.u(52), accepted_at = now()
                   WHERE id = pg_temp.id('E')$$, 'an order update succeeds while queueing is broken');
SELECT is((SELECT status::text FROM public.orders WHERE id = pg_temp.id('E')), 'accepted', 'the order change is saved');
SELECT is((SELECT source || ' ' || sqlstate FROM public.push_errors WHERE order_id = pg_temp.id('E')), 'order 23514',
  'the failure is recorded');
SELECT lives_ok(
  $$INSERT INTO public.dispatch_offers (order_id, round_no, attempt_no, rider_id, distance_to_pickup_m, expires_at)
    VALUES (pg_temp.order_for(702), 1, 1, pg_temp.u(53), 900, now() + interval '30 seconds')$$,
  'an offer is still made while queueing is broken');

INSERT INTO public.commission_cycles (rider_id, cycle_no, trips_required, trip_count, reference_code)
VALUES (pg_temp.u(54), 1, 4, 4, 'TESTREF2');
SELECT lives_ok($$UPDATE public.commission_cycles SET status = 'due', due_at = now() WHERE rider_id = pg_temp.u(54)$$,
  'commission changes still work while queueing is broken');
SELECT is((SELECT count(*)::integer FROM public.push_errors), 3, 'each failure is recorded once, without message text');

-- Even a broken error log does not block.
ALTER TABLE public.push_errors ADD CONSTRAINT test_break_errors CHECK (false) NOT VALID;
SELECT lives_ok($$UPDATE public.orders SET status = 'picked_up', picked_up_at = now() WHERE id = pg_temp.id('E')$$,
  'an order update succeeds while both queueing and the error log are broken');
ALTER TABLE public.push_errors DROP CONSTRAINT test_break_errors;
ALTER TABLE public.push_notifications DROP CONSTRAINT test_break_push;

-- A broken sender address does not block either.
SELECT vault.create_secret('not a url at all', 'push_sender_url');
SELECT vault.create_secret('test-secret-value', 'push_sender_secret');
SELECT lives_ok($$UPDATE public.orders SET arrived_dropoff_at = now() WHERE id = pg_temp.id('E')$$,
  'an order update succeeds with a broken sender address');
SELECT is((SELECT kind FROM public.push_notifications WHERE order_id = pg_temp.id('E')), 'pay_now',
  'and its notification is still queued for the next run');
SELECT is((SELECT count(*)::integer FROM public.push_errors WHERE message ~ 'test-secret-value'), 0,
  'the shared secret never reaches the error log');

-- ---------------------------------------------------------------------------
-- Kill switch and hourly cap
-- ---------------------------------------------------------------------------
UPDATE public.app_settings SET push_enabled = false;
INSERT INTO ids VALUES ('F', pg_temp.order_for(701));
UPDATE public.orders SET status = 'no_rider_found' WHERE id = pg_temp.id('F');
SELECT is((SELECT count(*)::integer FROM public.push_notifications WHERE order_id = pg_temp.id('F')), 0,
  'with push off nothing is queued');
SELECT is(public.kick_push_sender(), false, 'with push off the sender is not started');
SET LOCAL ROLE service_role;
SELECT is((SELECT count(*)::integer FROM public.claim_push_batch(100)), 0, 'with push off nothing is handed out');
RESET ROLE;
UPDATE public.app_settings SET push_enabled = true;

DELETE FROM public.push_notifications;
UPDATE public.app_settings SET push_hourly_cap_per_user = 10;
SELECT public.queue_push(pg_temp.u(702), 'customer', 'delivered', NULL, NULL, 'cap-' || n, 'Delivered',
                         'Your package has been delivered.', NULL)
  FROM generate_series(1, 12) AS n;
SELECT is((SELECT string_agg(status || ':' || c, ',' ORDER BY status)
             FROM (SELECT status, count(*) AS c FROM public.push_notifications GROUP BY status) s),
  'capped:2,queued:10', 'past the hourly cap, events are recorded as capped and never sent');
UPDATE public.app_settings SET push_hourly_cap_per_user = 60;
DELETE FROM public.push_notifications;

-- ---------------------------------------------------------------------------
-- Sender: claim and record
-- ---------------------------------------------------------------------------
SELECT public.queue_push(pg_temp.u(701), 'customer', 'delivered', pg_temp.id('A'), NULL, 'n1', 'Delivered',
                         'Your package has been delivered.', NULL);
SET LOCAL ROLE service_role;
SELECT is((SELECT count(*)::integer FROM public.claim_push_batch(100)), 0, 'nothing is handed out without a device');
RESET ROLE;
SELECT is((SELECT status FROM public.push_notifications WHERE dedupe_key = 'n1'), 'no_device',
  'a user without a device is marked no_device');

INSERT INTO public.push_tokens (user_id, token, platform) VALUES
  (pg_temp.u(701), pg_temp.token(21), 'android'), (pg_temp.u(701), pg_temp.token(22), 'android');
SELECT public.queue_push(pg_temp.u(701), 'customer', 'delivered', pg_temp.id('A'), NULL, 'n2', 'Delivered',
                         'Your package has been delivered.', NULL);
CREATE TEMP TABLE claimed AS SELECT * FROM public.claim_push_batch(100) LIMIT 0;
GRANT ALL ON claimed TO service_role;
SET LOCAL ROLE service_role;
INSERT INTO claimed SELECT * FROM public.claim_push_batch(100);
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM claimed), 2, 'one row per active device');
SELECT is((SELECT DISTINCT data ->> 'kind' || ' ' || (data ->> 'role') || ' ' || (data ->> 'order_id') FROM claimed),
  'delivered customer ' || pg_temp.id('A'), 'the payload says what to open');
SELECT is((SELECT status || ' ' || attempts FROM public.push_notifications WHERE dedupe_key = 'n2'), 'sending 1',
  'claiming marks the row as sending');
SET LOCAL ROLE service_role;
SELECT is((SELECT count(*)::integer FROM public.claim_push_batch(100)), 0, 'a row being sent is not handed out twice');

-- One device gone, the other fails for now: back in the queue.
SELECT is(public.record_push_results((SELECT jsonb_agg(jsonb_build_object(
    'notification_id', notification_id, 'token_id', token_id, 'ok', false,
    'error', CASE WHEN token = pg_temp.token(21) THEN 'DeviceNotRegistered' ELSE 'MessageRateExceeded' END))
  FROM claimed)), 1, 'results are recorded');
RESET ROLE;
SELECT is((SELECT count(*)::integer FROM public.push_tokens WHERE disabled_reason = 'device_not_registered'), 1,
  'a device Expo says is gone is turned off');
SELECT is((SELECT status || ' ' || last_error FROM public.push_notifications WHERE dedupe_key = 'n2'),
  'queued MessageRateExceeded', 'a temporary failure goes back in the queue');

-- Second try succeeds.
DELETE FROM claimed;
SET LOCAL ROLE service_role;
INSERT INTO claimed SELECT * FROM public.claim_push_batch(100);
SELECT is((SELECT count(*)::integer FROM claimed), 1, 'only the remaining device is used');
SELECT is(public.record_push_results((SELECT jsonb_agg(jsonb_build_object(
    'notification_id', notification_id, 'token_id', token_id, 'ok', true)) FROM claimed)), 1,
  'a delivered push is recorded');
SELECT is(public.record_push_results((SELECT jsonb_agg(jsonb_build_object(
    'notification_id', notification_id, 'token_id', token_id, 'ok', true)) FROM claimed)), 0,
  'recording the same results twice changes nothing');
RESET ROLE;
SELECT is((SELECT status || ' ' || attempts FROM public.push_notifications WHERE dedupe_key = 'n2'), 'sent 2',
  'the row is sent after 2 attempts');

-- Three failures: failed. Error text other than a code is not kept.
SELECT public.queue_push(pg_temp.u(701), 'customer', 'delivered', pg_temp.id('A'), NULL, 'n3', 'Delivered',
                         'Your package has been delivered.', NULL);
SET LOCAL ROLE service_role;
DO $$
BEGIN
  FOR i IN 1..3 LOOP
    PERFORM public.record_push_results((SELECT jsonb_agg(jsonb_build_object(
      'notification_id', notification_id, 'token_id', token_id, 'ok', false, 'error', 'token ExponentPushToken[x] 0803'))
      FROM public.claim_push_batch(100)));
  END LOOP;
END $$;
RESET ROLE;
SELECT is((SELECT status || ' ' || attempts || ' ' || last_error FROM public.push_notifications WHERE dedupe_key = 'n3'),
  'failed 3 error', 'after 3 failed attempts the row fails, keeping only a generic error code');

-- A row stuck in 'sending' is retried after 2 minutes.
SELECT public.queue_push(pg_temp.u(701), 'customer', 'delivered', pg_temp.id('A'), NULL, 'n4', 'Delivered',
                         'Your package has been delivered.', NULL);
SET LOCAL ROLE service_role;
SELECT count(*) FROM public.claim_push_batch(100);
RESET ROLE;
UPDATE public.push_notifications SET claimed_at = now() - interval '3 minutes' WHERE dedupe_key = 'n4';
SET LOCAL ROLE service_role;
SELECT is((SELECT count(*)::integer FROM public.claim_push_batch(100)), 1, 'a stuck row is handed out again');
RESET ROLE;

-- Expiry: an offer that is no longer pending, or a row past its time.
INSERT INTO ids VALUES ('G', pg_temp.order_for(702));
INSERT INTO public.push_tokens (user_id, token, platform) VALUES (pg_temp.u(52), pg_temp.token(31), 'android');
INSERT INTO public.dispatch_offers (order_id, round_no, attempt_no, rider_id, distance_to_pickup_m, expires_at)
VALUES (pg_temp.id('G'), 1, 1, pg_temp.u(52), 700, now() + interval '30 seconds');
UPDATE public.dispatch_offers SET status = 'declined', responded_at = now() WHERE order_id = pg_temp.id('G');
SELECT public.queue_push(pg_temp.u(701), 'customer', 'delivered', pg_temp.id('A'), NULL, 'n5', 'Delivered',
                         'Your package has been delivered.', now() - interval '1 second');
SET LOCAL ROLE service_role;
SELECT count(*) FROM public.claim_push_batch(100);
RESET ROLE;
SELECT is((SELECT string_agg(status, ',' ORDER BY dedupe_key) FROM public.push_notifications
            WHERE dedupe_key IN ('n5') OR kind = 'new_offer'), 'expired,expired',
  'an offer no longer pending, or a row past its time, is never sent');

-- Purge.
UPDATE public.push_notifications SET created_at = now() - interval '31 days' WHERE dedupe_key IN ('n2', 'n4');
SET LOCAL ROLE service_role;
SELECT lives_ok($$SELECT public.purge_push_history()$$, 'the daily purge runs');
RESET ROLE;
SELECT is((SELECT string_agg(dedupe_key, ',' ORDER BY dedupe_key) FROM public.push_notifications
            WHERE dedupe_key IN ('n2', 'n4')), 'n4', 'finished rows older than 30 days go; rows in flight stay');

-- ---------------------------------------------------------------------------
-- Privileges and messages
-- ---------------------------------------------------------------------------
SELECT ok(NOT has_function_privilege('authenticated', 'public.claim_push_batch(integer)', 'EXECUTE'),
  'clients cannot claim notifications');
SELECT ok(NOT has_function_privilege('authenticated', 'public.record_push_results(jsonb)', 'EXECUTE'),
  'clients cannot record results');
SELECT ok(NOT has_function_privilege('authenticated',
  'public.queue_push(uuid, text, text, uuid, uuid, text, text, text, timestamptz)', 'EXECUTE'),
  'clients cannot queue notifications');
SELECT ok(NOT has_function_privilege('authenticated', 'public.kick_push_sender()', 'EXECUTE'),
  'clients cannot start the sender');
SELECT ok(NOT has_function_privilege('anon', 'public.register_push_token(text, text)', 'EXECUTE'),
  'signed-out users cannot register a phone');
SELECT is((SELECT count(*)::integer FROM pg_proc
            WHERE proname IN ('register_push_token', 'unregister_push_token', 'claim_push_batch', 'record_push_results')
              AND prosrc ~ 'RAISE EXCEPTION ''[^'']*[0-9]'), 0, 'push error messages contain no numbers');

SELECT * FROM finish();
ROLLBACK;
