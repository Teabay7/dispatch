-- Order history and ratings (SPEC 3.1 step 7, SPEC 4 "Ratings after delivery").
--
--   * History needs no new function: customers and riders read their own orders through
--     the existing orders policy. Two indexes keep the newest-first lists fast.
--   * Only customers rate riders, 1 to 5, after a successful delivery: the order is
--     delivered with payment confirmed, and the rating is given within
--     rating_window_days of delivered_at. One rating per order; it cannot be changed.
--   * An optional comment of up to 200 characters, with no phone or account numbers.
--   * Ratings are written only through rate_order. The customer sees the rating they
--     gave; the rider sees only their average and count, once they have 3 or more.
--     Admins see everything. Nothing here touches money or the commission ledger.
--   * Every function here sets an empty search_path.

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
ALTER TABLE public.app_settings
  ADD COLUMN rating_window_days integer NOT NULL DEFAULT 7
    CONSTRAINT app_settings_rating_window_range CHECK (rating_window_days BETWEEN 1 AND 30);

-- ---------------------------------------------------------------------------
-- History: newest-first lists for each side
-- ---------------------------------------------------------------------------
CREATE INDEX orders_customer_created_idx ON public.orders (customer_id, created_at DESC);
CREATE INDEX orders_rider_created_idx ON public.orders (rider_id, created_at DESC)
  WHERE rider_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- ratings: comment rules, written only through rate_order
-- ---------------------------------------------------------------------------
-- The old insert policy required status 'completed', which no order ever reaches.
DROP POLICY ratings_insert_own ON public.ratings;

-- The rated rider must not see single ratings (or which order they came from).
DROP POLICY ratings_select_involved_or_admin ON public.ratings;
CREATE POLICY ratings_select_own_or_admin
  ON public.ratings FOR SELECT TO authenticated
  USING (from_id = auth.uid() OR public.is_admin());

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.ratings FROM anon, authenticated;

ALTER TABLE public.ratings
  ADD CONSTRAINT ratings_comment_rules CHECK (
    comment IS NULL
    OR (length(comment) BETWEEN 1 AND 200
        AND regexp_replace(comment, '[\s.-]', '', 'g') !~ '[0-9]{7,}')
  );

-- One rating per order (only the customer rates). The existing UNIQUE (order_id, from_id)
-- already allows only one per customer; this makes the rule explicit.
CREATE UNIQUE INDEX ratings_one_per_order ON public.ratings (order_id);

-- ---------------------------------------------------------------------------
-- Helpers (not callable by clients)
-- ---------------------------------------------------------------------------
-- Can the order's customer still rate it?
CREATE OR REPLACE FUNCTION public.can_rate_order(o public.orders)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT o.status IN ('delivered', 'completed')
     AND o.payment_status = 'paid'
     AND o.rider_id IS NOT NULL
     AND o.rider_id <> o.customer_id
     AND o.delivered_at IS NOT NULL
     AND now() <= o.delivered_at
                  + make_interval(days => (SELECT rating_window_days FROM public.app_settings WHERE id = 1))
     AND NOT EXISTS (SELECT 1 FROM public.ratings r WHERE r.order_id = o.id);
$$;

REVOKE ALL ON FUNCTION public.can_rate_order(public.orders) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Customer: rate the rider
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rate_order(p_order_id uuid, p_score integer, p_comment text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
  o public.orders%ROWTYPE;
  v_comment text := NULLIF(regexp_replace(btrim(coalesce(p_comment, '')), '\s+', ' ', 'g'), '');
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR uid IS NULL OR o.customer_id <> uid THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF NOT public.has_active_role('customer') THEN
    RAISE EXCEPTION 'Your customer account cannot rate riders right now';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ratings r WHERE r.order_id = o.id) THEN
    RAISE EXCEPTION 'You have already rated this delivery';
  END IF;
  IF NOT public.can_rate_order(o) THEN
    RAISE EXCEPTION 'You can rate a rider only after a successful delivery, for a few days';
  END IF;
  IF p_score IS NULL OR p_score NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'Choose from one to five stars';
  END IF;
  IF v_comment IS NOT NULL AND length(v_comment) > 200 THEN
    RAISE EXCEPTION 'Keep the comment shorter';
  END IF;
  -- Also catches numbers typed with spaces, dots or dashes ("0803 123 4567").
  IF regexp_replace(v_comment, '[\s.-]', '', 'g') ~ '[0-9]{7,}' THEN
    RAISE EXCEPTION 'Do not put phone or account numbers in the comment';
  END IF;

  INSERT INTO public.ratings (order_id, from_id, to_id, score, comment)
  VALUES (o.id, uid, o.rider_id, p_score, v_comment);
END;
$$;

-- The customer's own rating for one order, and whether they can still rate it.
CREATE OR REPLACE FUNCTION public.get_order_rating(p_order_id uuid)
RETURNS TABLE (score integer, comment text, rated_at timestamptz, can_rate boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  o public.orders%ROWTYPE;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT (o.customer_id = auth.uid() OR public.is_admin()) THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  RETURN QUERY
    SELECT r.score, r.comment, r.created_at,
           (r.id IS NULL AND public.can_rate_order(o) AND public.has_active_role('customer'))
      FROM (SELECT 1) one
      LEFT JOIN public.ratings r ON r.order_id = o.id;
END;
$$;

-- ---------------------------------------------------------------------------
-- Rider: own average and count (shown only from 3 ratings)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_rider_rating()
RETURNS TABLE (average numeric, rating_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN count(*) >= 3 THEN round(avg(r.score), 1) END,
         count(*)::integer
    FROM public.ratings r
   WHERE auth.uid() IS NOT NULL AND r.to_id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.rate_order(uuid, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_order_rating(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_rider_rating() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rate_order(uuid, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_order_rating(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_rider_rating() TO authenticated;
