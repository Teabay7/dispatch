-- The stale sweep with the "you're offline" push: the same stale rule (fresh riders
-- stay online, the location row goes with going offline), one notification per rider
-- the sweep sets offline and per online session, none for riders who go offline any
-- other way, wording without names or numbers, the kill switch, a broken outbox never
-- stops the sweep, a failing update is never hidden, and privileges.
-- Run locally with: supabase db start && supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(36);

-- ---------------------------------------------------------------------------
-- Fixtures (server context): riders 61..67, approved, verified bank, online,
-- with a location 20 m from Ede.
-- ---------------------------------------------------------------------------
CREATE FUNCTION pg_temp.u(n integer) RETURNS uuid LANGUAGE sql AS
$$ SELECT ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;

CREATE FUNCTION pg_temp.make_rider(p_n integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE id uuid := pg_temp.u(p_n);
BEGIN
  INSERT INTO auth.users (id, phone) VALUES (id, '2348000' || lpad(p_n::text, 6, '0'));
  INSERT INTO public.user_roles (user_id, role) VALUES (id, 'rider');
  INSERT INTO public.rider_details (user_id, full_name, bike_make_model, bike_colour, plate_number,
                                    id_photo_path, selfie_path, kyc_status)
  VALUES (id, 'Rider Sixtyone', 'Bajaj Boxer', 'Red', 'EDE-' || p_n, 'x/id.jpg', 'x/s.jpg', 'approved');
  INSERT INTO public.rider_bank_accounts (rider_id, bank_name, account_number, account_name, name_match,
                                          status, verified_name, verified_name_match, recorded_by, reviewed_at)
  VALUES (id, 'OPay', '70000' || lpad(p_n::text, 5, '0'), 'Rider ' || p_n, 'match', 'verified',
          'RIDER ' || p_n, 'match', 'test fixture', now());
  UPDATE public.rider_details SET is_online = true WHERE user_id = id;
  INSERT INTO public.rider_locations (rider_id, lat, lng) VALUES (id, 7.7452, 4.4450);
END $$;

-- Ages a rider's last location (the touch trigger would reset the time, so it is paused).
CREATE FUNCTION pg_temp.age_location(p_n integer, p_age interval) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  ALTER TABLE public.rider_locations DISABLE TRIGGER rider_locations_touch;
  UPDATE public.rider_locations SET updated_at = now() - p_age WHERE rider_id = pg_temp.u(p_n);
  ALTER TABLE public.rider_locations ENABLE TRIGGER rider_locations_touch;
END $$;

-- Moves when a rider went online (the stamp trigger keeps it otherwise).
CREATE FUNCTION pg_temp.online_since(p_n integer, p_age interval) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  ALTER TABLE public.rider_details DISABLE TRIGGER rider_details_stamp_online_since;
  UPDATE public.rider_details SET online_since = now() - p_age WHERE user_id = pg_temp.u(p_n);
  ALTER TABLE public.rider_details ENABLE TRIGGER rider_details_stamp_online_since;
END $$;

CREATE FUNCTION pg_temp.online(p_n integer) RETURNS boolean LANGUAGE sql AS
$$ SELECT is_online FROM public.rider_details WHERE user_id = pg_temp.u(p_n) $$;

CREATE FUNCTION pg_temp.offline_pushes(p_n integer) RETURNS integer LANGUAGE sql AS
$$ SELECT count(*)::integer FROM public.push_notifications WHERE user_id = pg_temp.u(p_n) AND kind = 'set_offline' $$;

SELECT pg_temp.make_rider(n) FROM generate_series(61, 68) AS n;
INSERT INTO auth.users (id, phone) VALUES (pg_temp.u(699), '2348000000699');
INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.u(699), 'customer');

-- 61 fresh; 62 location 10 min old; 63 no location, online for 10 min; 64 no location, just online.
SELECT pg_temp.age_location(62, interval '10 minutes');
DELETE FROM public.rider_locations WHERE rider_id IN (pg_temp.u(63), pg_temp.u(64));
SELECT pg_temp.online_since(63, interval '10 minutes');
-- The others are not part of the first sweep.
UPDATE public.rider_details SET is_online = false WHERE user_id IN (pg_temp.u(65), pg_temp.u(66), pg_temp.u(67));

-- ---------------------------------------------------------------------------
-- The stale rule is unchanged
-- ---------------------------------------------------------------------------
SELECT is(public.expire_stale_riders(), 2, 'the sweep sets the 2 stale riders offline and says how many');
SELECT is(pg_temp.online(61), true, 'a rider with a fresh location stays online');
SELECT is(pg_temp.online(62), false, 'a rider whose location is older than the stale window goes offline');
SELECT is(pg_temp.online(63), false, 'a rider online for longer than the window with no location goes offline');
SELECT is(pg_temp.online(64), true, 'a rider who has just gone online gets the grace period');
SELECT is((SELECT count(*)::integer FROM public.rider_locations WHERE rider_id = pg_temp.u(62)), 0,
  'going offline still deletes the location row');
SELECT is((SELECT count(*)::integer FROM public.rider_locations WHERE rider_id = pg_temp.u(61)), 1,
  'a fresh rider keeps their location');

-- ---------------------------------------------------------------------------
-- One notification per rider the sweep sets offline
-- ---------------------------------------------------------------------------
SELECT results_eq(
  $$SELECT user_id, role, title, body FROM public.push_notifications WHERE kind = 'set_offline' ORDER BY user_id$$,
  $$VALUES (pg_temp.u(62), 'rider'::text, 'You''re offline'::text,
            'Dispatch stopped receiving your location. Open Dispatch to go online again.'::text),
           (pg_temp.u(63), 'rider'::text, 'You''re offline'::text,
            'Dispatch stopped receiving your location. Open Dispatch to go online again.'::text)$$,
  'each rider set offline by the sweep is told, once'
);
SELECT is((SELECT count(*)::integer FROM public.push_notifications
            WHERE kind = 'set_offline' AND order_id IS NULL AND dispatch_offer_id IS NULL), 2,
  'the notification is not tied to an order (the app opens home)');
SELECT is((SELECT count(*)::integer FROM public.push_notifications
            WHERE kind = 'set_offline' AND regexp_replace(title || ' ' || body, '[\s.-]', '', 'g') ~ '[0-9]{7,}'), 0,
  'the notification holds no long numbers');
SELECT is((SELECT count(*)::integer FROM public.push_notifications
            WHERE kind = 'set_offline' AND (title || ' ' || body) ~* '(sixtyone|EDE-|ede,|opay|street)'), 0,
  'the notification holds no name, plate, bank or address');

-- The key is taken from online_since BEFORE the update clears it.
SELECT is((SELECT count(*)::integer FROM public.push_notifications
            WHERE kind = 'set_offline' AND dedupe_key LIKE '%:none'), 0,
  'the de-duplication key uses when the rider went online, read before going offline clears it');
SELECT is((SELECT dedupe_key FROM public.push_notifications WHERE kind = 'set_offline' AND user_id = pg_temp.u(63)),
  'set_offline:' || pg_temp.u(63) || ':' || extract(epoch FROM now() - interval '10 minutes')::bigint,
  'the key is the rider and the start of that online session');

SELECT is(public.expire_stale_riders(), 0, 'a second run sets nobody offline');
SELECT is((SELECT count(*)::integer FROM public.push_notifications WHERE kind = 'set_offline'), 2,
  'a second run sends nothing');

-- A new online session that goes stale again is a new notification.
UPDATE public.rider_details SET is_online = true WHERE user_id = pg_temp.u(62);
SELECT pg_temp.online_since(62, interval '7 minutes');
SELECT is(public.expire_stale_riders(), 1, 'the same rider can go stale again in a new online session');
SELECT is(pg_temp.offline_pushes(62), 2, 'two online sessions swept give two notifications');
SELECT is(public.expire_stale_riders(), 0, 'and running the sweep again adds none');
SELECT is(pg_temp.offline_pushes(62), 2, 'still two');

-- ---------------------------------------------------------------------------
-- Other ways of going offline send nothing
-- ---------------------------------------------------------------------------
UPDATE public.rider_details SET is_online = false WHERE user_id = pg_temp.u(61);
SELECT is(pg_temp.offline_pushes(61), 0, 'a rider who goes offline themselves is not notified');
UPDATE public.user_roles SET status = 'suspended', suspended_reason = 'test' WHERE user_id = pg_temp.u(64) AND role = 'rider';
SELECT is(pg_temp.online(64), false, 'suspension sets the rider offline');
SELECT is(pg_temp.offline_pushes(64), 0, 'and does not send "you''re offline"');

-- ---------------------------------------------------------------------------
-- Riders mid-job are not swept
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE job (id uuid);
WITH o AS (
  INSERT INTO public.orders (customer_id, rider_id, status, pickup_address, pickup_lat, pickup_lng,
                             dropoff_address, dropoff_lat, dropoff_lng, price_kobo, commission_kobo,
                             distance_m, distance_source, accepted_at)
  VALUES (pg_temp.u(699), pg_temp.u(68), 'accepted', 'TEST pickup, Ede', 7.7350, 4.4360,
          'TEST drop-off, Ede', 7.7450, 4.4450, 205000, 30750, 2350, 'routes', now())
  RETURNING id)
INSERT INTO job SELECT id FROM o;
SELECT pg_temp.age_location(68, interval '10 minutes');
UPDATE public.rider_details SET is_online = true WHERE user_id = pg_temp.u(62);
SELECT pg_temp.online_since(62, interval '8 minutes');

SELECT is(public.expire_stale_riders(), 1, 'a stale rider without a job is set offline; the one mid-job is not counted');
SELECT is((pg_temp.online(68), pg_temp.online(62))::text, '(t,f)', 'the rider mid-job stays online; the other goes offline');
SELECT is(pg_temp.offline_pushes(68), 0, 'the rider mid-job gets no notification');
SELECT is((SELECT count(*)::integer FROM public.rider_locations WHERE rider_id = pg_temp.u(68)), 1,
  'the rider mid-job keeps their last position (the customer can see when it was)');

UPDATE public.orders SET status = 'picked_up', picked_up_at = now() WHERE id = (SELECT id FROM job);
SELECT is(public.expire_stale_riders(), 0, 'still exempt after pickup');

UPDATE public.orders SET status = 'cancelled_by_customer' WHERE id = (SELECT id FROM job);
SELECT is(public.expire_stale_riders(), 1, 'once the job ends, the next run sets the stale rider offline');
SELECT is((pg_temp.online(68)::text || ' ' || pg_temp.offline_pushes(68)), 'false 1', 'and tells them, once');

-- ---------------------------------------------------------------------------
-- Kill switch, broken outbox, failing update
-- ---------------------------------------------------------------------------
UPDATE public.app_settings SET push_enabled = false;
UPDATE public.rider_details SET is_online = true WHERE user_id = pg_temp.u(65);
SELECT pg_temp.online_since(65, interval '10 minutes');
SELECT is(public.expire_stale_riders(), 1, 'with push off the sweep still sets stale riders offline');
SELECT is(pg_temp.offline_pushes(65), 0, 'and queues nothing');
UPDATE public.app_settings SET push_enabled = true;

ALTER TABLE public.push_notifications ADD CONSTRAINT test_break_push CHECK (false) NOT VALID;
UPDATE public.rider_details SET is_online = true WHERE user_id = pg_temp.u(66);
SELECT pg_temp.online_since(66, interval '10 minutes');
SELECT is(public.expire_stale_riders(), 1, 'a broken outbox does not stop the sweep');
SELECT is((SELECT pg_temp.online(66)::text || ' ' || (SELECT count(*) FROM public.push_errors WHERE source = 'stale')),
  'false 1', 'the rider is offline and the push failure is recorded');
ALTER TABLE public.push_notifications DROP CONSTRAINT test_break_push;

-- Only the notification step is caught: a failing update stops the sweep and changes nothing.
CREATE FUNCTION pg_temp.refuse_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'test: update refused';
END $$;
CREATE TRIGGER test_refuse_update BEFORE UPDATE ON public.rider_details
  FOR EACH ROW WHEN (OLD.user_id = '00000000-0000-0000-0000-000000000067') EXECUTE FUNCTION pg_temp.refuse_update();
ALTER TABLE public.rider_details DISABLE TRIGGER test_refuse_update;
UPDATE public.rider_details SET is_online = true WHERE user_id = pg_temp.u(67);
SELECT pg_temp.online_since(67, interval '10 minutes');
ALTER TABLE public.rider_details ENABLE TRIGGER test_refuse_update;
SELECT throws_ok($$SELECT public.expire_stale_riders()$$, 'P0001', 'test: update refused',
  'a failing update is not hidden: the sweep raises');
SELECT is(pg_temp.online(67), true, 'and nothing was changed by that run');
DROP TRIGGER test_refuse_update ON public.rider_details;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
SELECT ok(NOT has_function_privilege('authenticated', 'public.expire_stale_riders()', 'EXECUTE')
          AND NOT has_function_privilege('anon', 'public.expire_stale_riders()', 'EXECUTE')
          AND has_function_privilege('service_role', 'public.expire_stale_riders()', 'EXECUTE')
          AND (SELECT proconfig @> ARRAY['search_path=""'] AND prosecdef FROM pg_proc
                WHERE proname = 'expire_stale_riders' AND pronamespace = 'public'::regnamespace),
  'only the server runs the sweep; it is SECURITY DEFINER with an empty search_path');

SELECT * FROM finish();
ROLLBACK;
