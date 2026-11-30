-- Push notifications (SPEC 4 "Push notifications for order events").
--
--   * Phones register an Expo push token (register_push_token). One row per device; a
--     token that signs in to another account moves to it. Sign-out removes it.
--   * Triggers on orders, dispatch_offers and commission_cycles add one row per event to
--     the push_notifications outbox. A unique dedupe_key per event means the same
--     event is never queued twice.
--   * The text is fixed here. It never holds a name, address, phone or account number;
--     the only figures are an amount and a distance. A table check refuses 7 or more
--     digits in a row.
--   * Pushing can never block the change that caused it: every trigger catches its own
--     errors and records them in push_errors (no personal data, no message text).
--   * Sending: the send-push Edge Function claims queued rows (claim_push_batch), sends
--     them through Expo and records the results (record_push_results). It is started at
--     once through pg_net after the change is saved, and by a pg_cron job every 30 s
--     for retries (scheduled in the SQL Editor, see docs/push-notifications-admin.md).
--     The function URL and shared secret live in Supabase Vault, never in the repo.
--   * Settings: push_enabled (kill switch) and push_hourly_cap_per_user.
--   * Every function here sets an empty search_path. Nothing here touches money.

CREATE EXTENSION IF NOT EXISTS pg_net;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
ALTER TABLE public.app_settings
  ADD COLUMN push_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN push_hourly_cap_per_user integer NOT NULL DEFAULT 60
    CONSTRAINT app_settings_push_hourly_cap_range CHECK (push_hourly_cap_per_user BETWEEN 10 AND 500);

-- ---------------------------------------------------------------------------
-- Device tokens (functions only; no client policies)
-- ---------------------------------------------------------------------------
CREATE TABLE public.push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE CHECK (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$'),
  platform text NOT NULL CHECK (platform IN ('android', 'ios')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_registered_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz,
  disabled_reason text CHECK (disabled_reason IN ('device_not_registered')),
  CONSTRAINT push_tokens_disabled_reason CHECK ((disabled_at IS NULL) = (disabled_reason IS NULL))
);

CREATE INDEX push_tokens_user_active_idx ON public.push_tokens (user_id) WHERE disabled_at IS NULL;

ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_tokens FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- Outbox (functions only; no client policies)
-- ---------------------------------------------------------------------------
CREATE TABLE public.push_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('customer', 'rider')),
  kind text NOT NULL CHECK (kind IN (
    'rider_found', 'rider_cancelled', 'picked_up', 'pay_now', 'pin_ready', 'delivered',
    'no_rider_found', 'marked_unpaid',
    'new_offer', 'job_cancelled', 'customer_paid', 'admin_confirmed', 'commission_due')),
  order_id uuid REFERENCES public.orders (id),
  dispatch_offer_id uuid REFERENCES public.dispatch_offers (id),
  dedupe_key text NOT NULL UNIQUE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 200),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'no_device', 'capped', 'expired')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  last_error text CHECK (last_error ~ '^[A-Za-z_]{1,40}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  claimed_at timestamptz,
  sent_at timestamptz,
  -- Lock screens show this text: never a phone or account number.
  CONSTRAINT push_notifications_no_long_numbers CHECK (
    regexp_replace(title || ' ' || body, '[\s.-]', '', 'g') !~ '[0-9]{7,}')
);

CREATE INDEX push_notifications_queue_idx ON public.push_notifications (created_at)
  WHERE status IN ('queued', 'sending');
CREATE INDEX push_notifications_user_recent_idx ON public.push_notifications (user_id, created_at DESC);

ALTER TABLE public.push_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_notifications FROM anon, authenticated;

-- What went wrong while queueing or starting a send. No personal data, no message text.
CREATE TABLE public.push_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL CHECK (source IN ('order', 'offer', 'commission', 'kick')),
  order_id uuid,
  sqlstate text,
  message text CHECK (length(message) <= 200)
);

ALTER TABLE public.push_errors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_errors FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers (not callable by clients)
-- ---------------------------------------------------------------------------
-- Records a push failure. Never raises: a broken error log must not block anything.
CREATE OR REPLACE FUNCTION public.record_push_error(p_source text, p_order_id uuid, p_sqlstate text, p_message text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.push_errors (source, order_id, sqlstate, message)
  VALUES (p_source, p_order_id, left(p_sqlstate, 5),
          left(regexp_replace(coalesce(p_message, ''), '[0-9]{7,}', '#', 'g'), 200));
EXCEPTION WHEN OTHERS THEN
  NULL;
END;
$$;

-- "₦2,050"
CREATE OR REPLACE FUNCTION public.push_naira(p_kobo bigint)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT '₦' || to_char(floor(p_kobo / 100.0), 'FM9,999,999,990')
         || CASE WHEN p_kobo % 100 = 0 THEN '' ELSE '.' || lpad((p_kobo % 100)::text, 2, '0') END;
$$;

-- "850 m" or "1.2 km"
CREATE OR REPLACE FUNCTION public.push_distance(p_m integer)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN p_m < 1000 THEN p_m || ' m' ELSE to_char(p_m / 1000.0, 'FM9990.0') || ' km' END;
$$;

-- Queues one notification. Honours the kill switch and the hourly cap; a repeated
-- event (same dedupe_key) is ignored. Callers catch its errors.
CREATE OR REPLACE FUNCTION public.queue_push(
  p_user_id uuid, p_role text, p_kind text, p_order_id uuid, p_offer_id uuid,
  p_dedupe_key text, p_title text, p_body text, p_expires_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.app_settings%ROWTYPE;
  v_recent integer;
BEGIN
  SELECT * INTO s FROM public.app_settings WHERE id = 1;
  IF p_user_id IS NULL OR NOT s.push_enabled THEN
    RETURN;
  END IF;
  SELECT count(*) INTO v_recent FROM public.push_notifications
   WHERE user_id = p_user_id AND created_at > now() - interval '1 hour' AND status <> 'capped';

  INSERT INTO public.push_notifications
    (user_id, role, kind, order_id, dispatch_offer_id, dedupe_key, title, body, status, expires_at)
  VALUES (p_user_id, p_role, p_kind, p_order_id, p_offer_id, p_dedupe_key, p_title, p_body,
          CASE WHEN v_recent >= s.push_hourly_cap_per_user THEN 'capped' ELSE 'queued' END,
          coalesce(p_expires_at, now() + interval '1 hour'))
  ON CONFLICT (dedupe_key) DO NOTHING;
END;
$$;

-- Starts the send-push function through pg_net (sent only after the change is saved).
-- Returns false when the Vault values are not set yet. Never raises.
CREATE OR REPLACE FUNCTION public.kick_push_sender()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_url text;
  v_secret text;
BEGIN
  IF NOT (SELECT push_enabled FROM public.app_settings WHERE id = 1) THEN
    RETURN false;
  END IF;
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'push_sender_url';
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'push_sender_secret';
  IF v_url IS NULL OR v_secret IS NULL THEN
    RETURN false;
  END IF;
  PERFORM net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
    timeout_milliseconds := 10000
  );
  RETURN true;
EXCEPTION WHEN OTHERS THEN
  PERFORM public.record_push_error('kick', NULL, SQLSTATE, SQLERRM);
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.record_push_error(text, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.push_naira(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.push_distance(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.queue_push(uuid, text, text, uuid, uuid, text, text, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kick_push_sender() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Triggers: one notification per event. Each catches its own errors.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.push_on_order_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  o text := NEW.id::text;
BEGIN
  BEGIN
    -- Customer
    IF NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' AND NEW.rider_id IS NOT NULL THEN
      PERFORM public.queue_push(NEW.customer_id, 'customer', 'rider_found', NEW.id, NULL,
        'rider_found:' || o || ':' || NEW.rider_id, 'Rider found',
        'A rider accepted your delivery and is heading to the pickup.', NULL);
    END IF;
    IF OLD.status = 'accepted' AND NEW.status IN ('rider_requested', 'created') AND OLD.rider_id IS NOT NULL THEN
      PERFORM public.queue_push(NEW.customer_id, 'customer', 'rider_cancelled', NEW.id, NULL,
        'rider_cancelled:' || o || ':' || OLD.rider_id, 'Finding another rider',
        'Your rider cancelled before pickup. We are finding you another rider.', NULL);
    END IF;
    IF NEW.status = 'picked_up' AND OLD.status IS DISTINCT FROM 'picked_up' THEN
      PERFORM public.queue_push(NEW.customer_id, 'customer', 'picked_up', NEW.id, NULL,
        'picked_up:' || o, 'Package picked up', 'Your package is on its way to the drop-off.', NULL);
    END IF;
    IF NEW.arrived_dropoff_at IS NOT NULL AND OLD.arrived_dropoff_at IS NULL THEN
      PERFORM public.queue_push(NEW.customer_id, 'customer', 'pay_now', NEW.id, NULL,
        'pay_now:' || o, 'Rider at the drop-off',
        'Pay ' || public.push_naira(NEW.price_kobo) || ' to the rider''s account shown in the app.', NULL);
    END IF;
    IF NEW.payment_status = 'paid' AND OLD.payment_status IS DISTINCT FROM 'paid' AND NEW.status = 'picked_up' THEN
      PERFORM public.queue_push(NEW.customer_id, 'customer', 'pin_ready', NEW.id, NULL,
        'pin_ready:' || o, 'Payment confirmed',
        'Your delivery PIN is ready in the app. Give it to the receiver.', NULL);
    END IF;
    IF NEW.status IN ('delivered', 'completed') AND OLD.status NOT IN ('delivered', 'completed') THEN
      PERFORM public.queue_push(NEW.customer_id, 'customer', 'delivered', NEW.id, NULL,
        'delivered:' || o, 'Delivered', 'Your package has been delivered.', NULL);
    END IF;
    IF NEW.status = 'no_rider_found' AND OLD.status IS DISTINCT FROM 'no_rider_found' THEN
      PERFORM public.queue_push(NEW.customer_id, 'customer', 'no_rider_found', NEW.id, NULL,
        'no_rider_found:' || o || ':' || NEW.dispatch_round, 'No rider found',
        'No rider was available nearby. Open the app to search again.', NULL);
    END IF;
    IF NEW.status = 'payment_failed' AND OLD.status IS DISTINCT FROM 'payment_failed' THEN
      PERFORM public.queue_push(NEW.customer_id, 'customer', 'marked_unpaid', NEW.id, NULL,
        'marked_unpaid:' || o, 'Not delivered',
        'The rider marked your order unpaid. If you paid, report a payment problem in the app.', NULL);
    END IF;

    -- Rider
    IF NEW.status IN ('cancelled_by_customer', 'cancelled_by_rider')
       AND OLD.status IN ('accepted', 'picked_up') AND OLD.rider_id IS NOT NULL THEN
      PERFORM public.queue_push(OLD.rider_id, 'rider', 'job_cancelled', NEW.id, NULL,
        'job_cancelled:' || o || ':' || OLD.rider_id, 'Job cancelled',
        'This job was cancelled. Open the app for details.', NULL);
    END IF;
    IF NEW.customer_reported_paid_at IS NOT NULL AND OLD.customer_reported_paid_at IS NULL
       AND NEW.rider_id IS NOT NULL THEN
      PERFORM public.queue_push(NEW.rider_id, 'rider', 'customer_paid', NEW.id, NULL,
        'customer_paid:' || o, 'Customer says they paid',
        'Check your own bank app for ' || public.push_naira(NEW.price_kobo) || ' before you confirm.', NULL);
    END IF;
    IF NEW.payment_status = 'paid' AND OLD.payment_status IS DISTINCT FROM 'paid'
       AND NEW.payment_confirmed_by = 'admin' AND NEW.rider_id IS NOT NULL THEN
      PERFORM public.queue_push(NEW.rider_id, 'rider', 'admin_confirmed', NEW.id, NULL,
        'admin_confirmed:' || o, 'Payment confirmed by Dispatch',
        'Dispatch confirmed the customer''s payment. Open the job for details.', NULL);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    PERFORM public.record_push_error('order', NEW.id, SQLSTATE, SQLERRM);
  END;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.push_on_new_offer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_price bigint;
BEGIN
  BEGIN
    IF NEW.status = 'pending' THEN
      SELECT price_kobo INTO v_price FROM public.orders WHERE id = NEW.order_id;
      PERFORM public.queue_push(NEW.rider_id, 'rider', 'new_offer', NEW.order_id, NEW.id,
        'new_offer:' || NEW.id, 'New delivery request',
        public.push_distance(NEW.distance_to_pickup_m) || ' to pickup, ' || public.push_naira(v_price)
          || '. Open the app to accept.',
        NEW.expires_at);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    PERFORM public.record_push_error('offer', NEW.order_id, SQLSTATE, SQLERRM);
  END;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.push_on_commission_due()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  BEGIN
    IF NEW.status = 'due' AND OLD.status IS DISTINCT FROM 'due' THEN
      PERFORM public.queue_push(NEW.rider_id, 'rider', 'commission_due', NULL, NULL,
        'commission_due:' || NEW.id, 'Commission due',
        'You have been taken offline. Pay the commission you owe to go online again.', NULL);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    PERFORM public.record_push_error('commission', NULL, SQLSTATE, SQLERRM);
  END;
  RETURN NULL;
END;
$$;

-- After new rows are queued, start a send at once (pg_net waits for the commit).
CREATE OR REPLACE FUNCTION public.push_kick_after_queue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  BEGIN
    IF EXISTS (SELECT 1 FROM new_rows WHERE status = 'queued') THEN
      PERFORM public.kick_push_sender();
    END IF;
  EXCEPTION WHEN OTHERS THEN
    PERFORM public.record_push_error('kick', NULL, SQLSTATE, SQLERRM);
  END;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.push_on_order_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.push_on_new_offer() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.push_on_commission_due() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.push_kick_after_queue() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER orders_queue_push
  AFTER UPDATE OF status, payment_status, arrived_dropoff_at, customer_reported_paid_at ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.push_on_order_change();

CREATE TRIGGER dispatch_offers_queue_push
  AFTER INSERT ON public.dispatch_offers
  FOR EACH ROW EXECUTE FUNCTION public.push_on_new_offer();

CREATE TRIGGER commission_cycles_queue_push
  AFTER UPDATE OF status ON public.commission_cycles
  FOR EACH ROW EXECUTE FUNCTION public.push_on_commission_due();

CREATE TRIGGER push_notifications_kick
  AFTER INSERT ON public.push_notifications
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.push_kick_after_queue();

-- ---------------------------------------------------------------------------
-- Phones: register and remove a token
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_push_token(p_token text, p_platform text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Sign in first';
  END IF;
  IF p_token IS NULL OR p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$'
     OR p_platform IS NULL OR p_platform NOT IN ('android', 'ios') THEN
    RAISE EXCEPTION 'This phone could not be set up for notifications';
  END IF;

  -- A token belongs to one device; if that device signs in to another account, move it.
  INSERT INTO public.push_tokens (user_id, token, platform)
  VALUES (uid, p_token, p_platform)
  ON CONFLICT (token) DO UPDATE
    SET user_id = uid, platform = p_platform, last_registered_at = now(),
        disabled_at = NULL, disabled_reason = NULL;

  -- At most 5 devices per account: drop the oldest.
  DELETE FROM public.push_tokens
   WHERE user_id = uid
     AND id NOT IN (SELECT id FROM public.push_tokens WHERE user_id = uid
                     ORDER BY last_registered_at DESC LIMIT 5);
END;
$$;

-- Sign-out: remove this phone's token from the signed-in account. Quietly does nothing
-- when the token is not theirs.
CREATE OR REPLACE FUNCTION public.unregister_push_token(p_token text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.push_tokens WHERE token = p_token AND user_id = auth.uid() AND auth.uid() IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.register_push_token(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unregister_push_token(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unregister_push_token(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Sender (service role only): claim a batch, record the results
-- ---------------------------------------------------------------------------
-- Returns one row per (notification, active device). Expired rows (an offer no longer
-- pending, or past expires_at) are marked expired; rows for users without an active
-- device are marked no_device. A row stuck in 'sending' for 2 minutes is retried.
CREATE OR REPLACE FUNCTION public.claim_push_batch(p_limit integer DEFAULT 100)
RETURNS TABLE (notification_id uuid, token_id uuid, token text, title text, body text, data jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ids uuid[];
BEGIN
  IF NOT (SELECT push_enabled FROM public.app_settings WHERE id = 1) THEN
    RETURN;
  END IF;

  UPDATE public.push_notifications n
     SET status = 'expired'
   WHERE n.status IN ('queued', 'sending')
     AND (n.expires_at <= now()
          OR (n.dispatch_offer_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM public.dispatch_offers d
                               WHERE d.id = n.dispatch_offer_id AND d.status = 'pending')));

  SELECT array_agg(c.id) INTO v_ids
    FROM (SELECT n.id FROM public.push_notifications n
           WHERE n.status = 'queued'
              OR (n.status = 'sending' AND n.claimed_at < now() - interval '2 minutes')
           ORDER BY n.created_at
           LIMIT greatest(1, least(coalesce(p_limit, 100), 500))
           FOR UPDATE SKIP LOCKED) c;
  IF v_ids IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.push_notifications n
     SET status = 'no_device'
   WHERE n.id = ANY (v_ids)
     AND NOT EXISTS (SELECT 1 FROM public.push_tokens t WHERE t.user_id = n.user_id AND t.disabled_at IS NULL);

  UPDATE public.push_notifications n
     SET status = 'sending', attempts = n.attempts + 1, claimed_at = now()
   WHERE n.id = ANY (v_ids) AND n.status IN ('queued', 'sending') AND n.attempts < 3;

  -- Stuck in 'sending' with no attempts left.
  UPDATE public.push_notifications n
     SET status = 'failed', last_error = coalesce(n.last_error, 'no_result')
   WHERE n.id = ANY (v_ids) AND n.status = 'sending' AND n.attempts >= 3 AND n.claimed_at < now();

  RETURN QUERY
    SELECT n.id, t.id, t.token, n.title, n.body,
           jsonb_build_object('kind', n.kind, 'role', n.role, 'order_id', n.order_id)
      FROM public.push_notifications n
      JOIN public.push_tokens t ON t.user_id = n.user_id AND t.disabled_at IS NULL
     WHERE n.id = ANY (v_ids) AND n.status = 'sending' AND n.claimed_at = now()
     ORDER BY n.created_at;
END;
$$;

-- p_results: [{"notification_id": uuid, "token_id": uuid, "ok": bool, "error": "DeviceNotRegistered"}]
-- Only rows still 'sending' change, so recording the same results twice does nothing.
CREATE OR REPLACE FUNCTION public.record_push_results(p_results jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  r record;
  v_done integer := 0;
BEGIN
  IF p_results IS NULL OR jsonb_typeof(p_results) <> 'array' THEN
    RAISE EXCEPTION 'Results must be a list';
  END IF;

  -- Devices Expo says are gone.
  UPDATE public.push_tokens t
     SET disabled_at = now(), disabled_reason = 'device_not_registered'
    FROM jsonb_array_elements(p_results) e
   WHERE t.id = (e ->> 'token_id')::uuid
     AND NOT coalesce((e ->> 'ok')::boolean, false)
     AND e ->> 'error' = 'DeviceNotRegistered'
     AND t.disabled_at IS NULL;

  FOR r IN
    SELECT (e ->> 'notification_id')::uuid AS notification_id,
           bool_or(coalesce((e ->> 'ok')::boolean, false)) AS any_ok,
           -- Error codes only (letters and underscores); anything else becomes 'error'.
           -- A gone device says less about the row than another device's error.
           (array_agg(CASE WHEN e ->> 'error' ~ '^[A-Za-z_]{1,40}$' THEN e ->> 'error' ELSE 'error' END
                      ORDER BY (e ->> 'error' = 'DeviceNotRegistered'), e ->> 'error')
             FILTER (WHERE NOT coalesce((e ->> 'ok')::boolean, false)))[1] AS err
      FROM jsonb_array_elements(p_results) e
     GROUP BY 1
  LOOP
    UPDATE public.push_notifications n
       SET status = CASE
             WHEN r.any_ok THEN 'sent'
             WHEN NOT EXISTS (SELECT 1 FROM public.push_tokens t
                               WHERE t.user_id = n.user_id AND t.disabled_at IS NULL) THEN 'no_device'
             WHEN n.attempts >= 3 THEN 'failed'
             ELSE 'queued' END,
           sent_at = CASE WHEN r.any_ok THEN now() ELSE NULL END,
           last_error = CASE WHEN r.any_ok THEN NULL ELSE coalesce(r.err, 'error') END
     WHERE n.id = r.notification_id AND n.status = 'sending';
    IF FOUND THEN
      v_done := v_done + 1;
    END IF;
  END LOOP;
  RETURN v_done;
END;
$$;

-- Daily: drop finished outbox rows, old errors and long-dead tokens after 30 days.
CREATE OR REPLACE FUNCTION public.purge_push_history()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.push_notifications
   WHERE created_at < now() - interval '30 days' AND status NOT IN ('queued', 'sending');
  DELETE FROM public.push_errors WHERE created_at < now() - interval '30 days';
  DELETE FROM public.push_tokens WHERE disabled_at < now() - interval '30 days';
$$;

REVOKE ALL ON FUNCTION public.claim_push_batch(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_push_results(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.purge_push_history() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_push_batch(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_push_results(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.purge_push_history() TO service_role;
