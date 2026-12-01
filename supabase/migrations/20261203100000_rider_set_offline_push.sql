-- "You're offline" push for riders set offline by the stale sweep (feature 9,
-- background location). With background sharing a rider may not be looking at the
-- app, so when their location stops arriving (the phone killed the app, location
-- turned off, no network for too long) and the sweep sets them offline, they are told.
--
--   * Adds 'set_offline' to the push kinds.
--   * Replaces expire_stale_riders() with the same rule (no update within
--     rider_stale_after_minutes = offline; going offline still deletes the location
--     row through the existing trigger) plus one notification per rider it sets
--     offline. A rider who goes offline themselves gets nothing.
--   * Riders mid-job (an order in accepted or picked_up) are NOT set offline by the
--     sweep: going offline would delete their location, so they could not mark
--     arrival at the drop-off and the customer would lose their last position.
--     Dispatch never offers them a new job while that order is active anyway. They
--     are swept on the first run after the job ends, if still stale.
--   * One notification per online session (dedupe key uses online_since), fixed text,
--     no names, addresses or numbers, and the kill switch and hourly cap apply
--     (queue_push).
--   * A failure to queue never stops the sweep: each rider's notification is queued in
--     its own error-catching block and failures go to push_errors.
--   * Nothing else in push notifications, dispatch or money changes.

-- ---------------------------------------------------------------------------
-- Push kind
-- ---------------------------------------------------------------------------
ALTER TABLE public.push_notifications DROP CONSTRAINT push_notifications_kind_check;
ALTER TABLE public.push_notifications ADD CONSTRAINT push_notifications_kind_check CHECK (kind IN (
  'rider_found', 'rider_cancelled', 'picked_up', 'pay_now', 'pin_ready', 'delivered',
  'no_rider_found', 'marked_unpaid',
  'new_offer', 'job_cancelled', 'customer_paid', 'admin_confirmed', 'commission_due',
  'set_offline'));

ALTER TABLE public.push_errors DROP CONSTRAINT push_errors_source_check;
ALTER TABLE public.push_errors ADD CONSTRAINT push_errors_source_check
  CHECK (source IN ('order', 'offer', 'commission', 'kick', 'stale'));

-- ---------------------------------------------------------------------------
-- The stale sweep, now with the "you're offline" notification
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_stale_riders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cutoff timestamptz := public.rider_stale_cutoff();
  expired integer := 0;
  r record;
BEGIN
  -- Same rule as before: last seen at the latest location update, or when the rider
  -- went online if none has arrived; older than the cutoff = stale. Riders mid-job
  -- are left online (see the header).
  FOR r IN
    WITH stale AS (
      SELECT rd.user_id, rd.online_since
        FROM public.rider_details rd
       WHERE rd.is_online
         AND COALESCE(
               (SELECT rl.updated_at FROM public.rider_locations rl WHERE rl.rider_id = rd.user_id),
               rd.online_since,
               '-infinity'::timestamptz
             ) < cutoff
         AND NOT EXISTS (
               SELECT 1 FROM public.orders o
                WHERE o.rider_id = rd.user_id AND o.status IN ('accepted', 'picked_up'))
         FOR UPDATE OF rd
    )
    UPDATE public.rider_details rd
       SET is_online = false
      FROM stale s
     WHERE rd.user_id = s.user_id
    RETURNING rd.user_id, s.online_since
  LOOP
    expired := expired + 1;
    BEGIN
      PERFORM public.queue_push(r.user_id, 'rider', 'set_offline', NULL, NULL,
        'set_offline:' || r.user_id || ':' || coalesce(extract(epoch FROM r.online_since)::bigint::text, 'none'),
        'You''re offline',
        'Dispatch stopped receiving your location. Open Dispatch to go online again.',
        NULL);
    EXCEPTION WHEN OTHERS THEN
      PERFORM public.record_push_error('stale', NULL, SQLSTATE, SQLERRM);
    END;
  END LOOP;
  RETURN expired;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_stale_riders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_riders() TO service_role;
