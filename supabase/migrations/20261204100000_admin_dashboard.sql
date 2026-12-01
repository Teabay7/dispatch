-- Admin dashboard (feature 10): the database side.
--
--   1. Admin powers need the authenticator step: is_admin() also requires the login
--      token's aal = 'aal2' (phone OTP plus TOTP). Every existing admin rule and
--      function inherits this. The SQL Editor and the service role are unaffected.
--   2. admin_audit_log: append-only record of every dashboard action and every view of
--      a KYC photo or a bank account number, with the admin's id from the login token.
--   3. Identity from the login, never from the browser:
--      - dash_* functions (what the dashboard calls) take no "recorded by" argument;
--        they pass admin_identity() to the existing admin functions and write the
--        audit row themselves;
--      - BEFORE INSERT triggers on the append-only tables that store "recorded by"
--        (commission_entries payments and reversals, order_admin_actions,
--        cancellation_events by an admin, company_payment_account_changes) and on
--        user_roles replace that text with the signed-in admin's identity and write the
--        audit row when the writer is a signed-in admin. They change nothing else.
--      - BEFORE UPDATE triggers on rider_bank_accounts, order_payment_disputes,
--        admin_review_flags, rider_details (kyc_status), app_settings and user_roles do
--        the same for admin decisions made outside the dashboard. They do nothing
--        unless the writer is a signed-in admin with the authenticator step AND the
--        decision column changes to an admin decision. Sweeps, cron jobs, the SQL
--        Editor, the service role, and riders or customers changing their own rows never
--        trigger them. None of them touches the commission ledger.
--   4. No acting on yourself: an admin cannot review their own KYC or bank account,
--      act on an order they are the customer or rider of, record or reverse their own
--      commission, or resolve their own review flag.
--   5. Sensitive data only through logged requests:
--      - KYC photos: an admin can read a rider's files only during a 2-minute grant
--        created by dash_open_kyc_photos(), which is logged;
--      - bank accounts: admins no longer read rider_bank_accounts directly; lists show
--        masked numbers and dash_reveal_bank_account() logs each full view.
--   6. Read helpers for the dashboard and a sign-in throttle (per admin and per IP,
--      no phone numbers or IP addresses stored).
--
-- Every function here is SECURITY DEFINER with an empty search_path, EXECUTE revoked
-- from PUBLIC, and granted only where needed. No applied migration is edited.

-- ---------------------------------------------------------------------------
-- 1. Admin powers need the authenticator step (aal2)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
     AND EXISTS (
       SELECT 1 FROM public.user_roles
        WHERE user_id = auth.uid() AND role = 'admin' AND status = 'active'
     );
$$;

-- ---------------------------------------------------------------------------
-- 2. Audit log (append-only)
-- ---------------------------------------------------------------------------
CREATE TABLE public.admin_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  admin_id uuid NOT NULL REFERENCES public.profiles (id),
  action text NOT NULL CHECK (action ~ '^[a-z_]{3,40}$'),
  target_type text NOT NULL CHECK (target_type IN (
    'rider', 'kyc_photos', 'bank_account', 'order', 'dispute', 'commission_entry',
    'commission_cycle', 'review_flag', 'settings', 'service_area', 'company_account', 'user')),
  target_id uuid,
  -- Short facts only (outcome, amount, field names). Never photos, account or phone
  -- numbers, tokens or codes: the functions below never put them here.
  details jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(details) = 'object' AND octet_length(details::text) <= 2000)
);

CREATE INDEX admin_audit_log_at_idx ON public.admin_audit_log (at DESC);
CREATE INDEX admin_audit_log_admin_idx ON public.admin_audit_log (admin_id, at DESC);
CREATE INDEX admin_audit_log_target_idx ON public.admin_audit_log (target_id);

CREATE TRIGGER admin_audit_log_no_update
  BEFORE UPDATE OR DELETE ON public.admin_audit_log
  FOR EACH ROW EXECUTE FUNCTION public.reject_ledger_mutation();
CREATE TRIGGER admin_audit_log_no_truncate
  BEFORE TRUNCATE ON public.admin_audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.reject_ledger_mutation();

ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_audit_log FROM anon, authenticated;
GRANT SELECT ON public.admin_audit_log TO authenticated;
CREATE POLICY admin_audit_log_select_admin
  ON public.admin_audit_log FOR SELECT TO authenticated USING (public.is_admin());

-- The signed-in admin for "recorded by" fields: their name (digits removed: those
-- fields refuse 7+ digit runs) and the first 4 characters of their user id, so two
-- admins with the same or no name can be told apart. Example: "Ade (admin a1b2)".
CREATE OR REPLACE FUNCTION public.admin_identity()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
           (SELECT nullif(btrim(regexp_replace(coalesce(p.full_name, ''), '[0-9]', '', 'g')), '')
              FROM public.profiles p WHERE p.id = auth.uid()),
           'Admin') || ' (admin ' || left(auth.uid()::text, 4) || ')';
$$;

-- Is the current writer a signed-in admin (the dashboard), not the SQL Editor?
CREATE OR REPLACE FUNCTION public.signed_in_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL AND public.is_admin();
$$;

CREATE OR REPLACE FUNCTION public.write_admin_audit(p_action text, p_target_type text, p_target_id uuid, p_details jsonb)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.admin_audit_log (admin_id, action, target_type, target_id, details)
  VALUES (auth.uid(), p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb));
$$;

-- dash_* functions mark the current statement as audited, so the triggers fired by the
-- same call don't log it twice. Tied to this statement's start time, so it never
-- covers a later statement in the same transaction.
CREATE OR REPLACE FUNCTION public.dash_audited()
RETURNS boolean
LANGUAGE sql
VOLATILE
SET search_path = ''
AS $$
  SELECT coalesce(current_setting('dispatch.dash_audited', true), '') = statement_timestamp()::text;
$$;

REVOKE ALL ON FUNCTION public.admin_identity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.signed_in_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.write_admin_audit(text, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dash_audited() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3 + 4. INSERT triggers: identity, audit, and no acting on yourself
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.order_party(p_order_id uuid, p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.orders o
                  WHERE o.id = p_order_id AND p_user IN (o.customer_id, coalesce(o.rider_id, o.customer_id)));
$$;
REVOKE ALL ON FUNCTION public.order_party(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_stamp_commission_entry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Trip commission is charged by the system; only payments and reversals are admin entries.
  IF NEW.type IN ('payment', 'reversal') AND public.signed_in_admin() THEN
    IF NEW.rider_id = auth.uid() THEN
      RAISE EXCEPTION 'You cannot record or reverse your own commission';
    END IF;
    NEW.recorded_by := public.admin_identity();
    IF NOT public.dash_audited() THEN
      PERFORM public.write_admin_audit(
        CASE NEW.type WHEN 'payment' THEN 'record_commission_payment' ELSE 'reverse_commission_entry' END,
        'commission_entry', NEW.id, jsonb_build_object('amount_kobo', NEW.amount_kobo, 'rider_id', NEW.rider_id));
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_stamp_order_action()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.signed_in_admin() THEN
    IF public.order_party(NEW.order_id, auth.uid()) THEN
      RAISE EXCEPTION 'You cannot act on your own order';
    END IF;
    NEW.recorded_by := public.admin_identity();
    IF NOT public.dash_audited() THEN
      PERFORM public.write_admin_audit(NEW.action, 'order', NEW.order_id, '{}'::jsonb);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_stamp_cancellation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.role = 'admin' AND public.signed_in_admin() THEN
    IF public.order_party(NEW.order_id, auth.uid()) THEN
      RAISE EXCEPTION 'You cannot act on your own order';
    END IF;
    NEW.recorded_by := public.admin_identity();
    IF NOT public.dash_audited() THEN
      PERFORM public.write_admin_audit('admin_cancel', 'order', NEW.order_id, '{}'::jsonb);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_stamp_company_account_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.signed_in_admin() THEN
    NEW.changed_by := public.admin_identity();
    NEW.changed_by_user := auth.uid();
    IF NOT public.dash_audited() THEN
      -- The field name only: never the account number itself.
      PERFORM public.write_admin_audit('change_company_account', 'company_account', NULL,
                                       jsonb_build_object('field', NEW.field));
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_stamp_commission_entry() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_stamp_order_action() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_stamp_cancellation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_stamp_company_account_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER commission_entries_admin_stamp
  BEFORE INSERT ON public.commission_entries
  FOR EACH ROW EXECUTE FUNCTION public.admin_stamp_commission_entry();
CREATE TRIGGER order_admin_actions_admin_stamp
  BEFORE INSERT ON public.order_admin_actions
  FOR EACH ROW EXECUTE FUNCTION public.admin_stamp_order_action();
CREATE TRIGGER cancellation_events_admin_stamp
  BEFORE INSERT ON public.cancellation_events
  FOR EACH ROW EXECUTE FUNCTION public.admin_stamp_cancellation();
CREATE TRIGGER company_payment_account_changes_admin_stamp
  BEFORE INSERT ON public.company_payment_account_changes
  FOR EACH ROW EXECUTE FUNCTION public.admin_stamp_company_account_change();

-- A signed-in admin giving someone a role (for example making another admin).
CREATE OR REPLACE FUNCTION public.admin_stamp_role_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.signed_in_admin() AND NOT public.dash_audited() AND NEW.user_id IS DISTINCT FROM auth.uid() THEN
    PERFORM public.write_admin_audit('grant_role', 'user', NEW.user_id, jsonb_build_object('role', NEW.role));
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_stamp_role_insert() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER user_roles_admin_stamp_insert
  BEFORE INSERT ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.admin_stamp_role_insert();

-- ---------------------------------------------------------------------------
-- 3b + 4b. BEFORE UPDATE triggers: admin decisions made outside the dashboard.
-- Each returns at once unless (1) the writer is a signed-in admin with the
-- authenticator step, (2) no dash_* function already handled it, and (3) the decision
-- column changed to an admin decision. Then: not on yourself, identity, audit.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_decision_applies()
RETURNS boolean
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.signed_in_admin() AND NOT public.dash_audited();
$$;
REVOKE ALL ON FUNCTION public.admin_decision_applies() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_stamp_bank_account_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Only an admin's decision: approve, reject, revoke. 'replaced' and 'withdrawn' come
  -- from the rider's own new account and are never touched.
  IF NEW.status IS NOT DISTINCT FROM OLD.status
     OR NEW.status::text NOT IN ('verified', 'rejected', 'revoked')
     OR NOT public.admin_decision_applies() THEN
    RETURN NEW;
  END IF;
  IF NEW.rider_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot review your own bank account';
  END IF;
  IF NEW.status::text = 'revoked' THEN
    NEW.revoked_recorded_by := public.admin_identity();
  ELSE
    NEW.recorded_by := public.admin_identity();
  END IF;
  PERFORM public.write_admin_audit(
    CASE NEW.status::text WHEN 'verified' THEN 'approve_bank_account'
                          WHEN 'rejected' THEN 'reject_bank_account' ELSE 'revoke_bank_account' END,
    'bank_account', NEW.id, '{}'::jsonb);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_stamp_dispute_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Only resolving. 'withdrawn' happens when a payment is confirmed and is never touched.
  IF NEW.status IS NOT DISTINCT FROM OLD.status OR NEW.status <> 'resolved'
     OR NOT public.admin_decision_applies() THEN
    RETURN NEW;
  END IF;
  IF public.order_party(NEW.order_id, auth.uid()) THEN
    RAISE EXCEPTION 'You cannot act on your own order';
  END IF;
  NEW.resolved_by := public.admin_identity();
  PERFORM public.write_admin_audit('resolve_dispute', 'dispute', NEW.id,
    jsonb_build_object('outcome', NEW.outcome, 'found_false', NEW.found_false));
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_stamp_flag_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.resolved_at IS NOT NULL OR NEW.resolved_at IS NULL OR NOT public.admin_decision_applies() THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot resolve a flag about yourself';
  END IF;
  NEW.resolved_by := public.admin_identity();
  PERFORM public.write_admin_audit('resolve_review_flag', 'review_flag', NEW.id, '{}'::jsonb);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_stamp_kyc_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Only an admin's decision. A rider re-submitting (back to 'pending') is never touched.
  IF NEW.kyc_status IS NOT DISTINCT FROM OLD.kyc_status
     OR NEW.kyc_status::text NOT IN ('approved', 'rejected')
     OR NOT public.admin_decision_applies() THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot review your own verification';
  END IF;
  PERFORM public.write_admin_audit(CASE NEW.kyc_status::text WHEN 'approved' THEN 'approve_kyc' ELSE 'reject_kyc' END,
                                   'rider', NEW.user_id, '{}'::jsonb);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_stamp_settings_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_changes jsonb;
BEGIN
  IF NOT public.admin_decision_applies() THEN
    RETURN NEW;
  END IF;
  SELECT coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}'::jsonb)
    INTO v_changes
    FROM jsonb_each(to_jsonb(NEW)) n
    JOIN jsonb_each(to_jsonb(OLD)) o USING (key)
   WHERE n.value IS DISTINCT FROM o.value AND n.key <> 'updated_at';
  IF v_changes <> '{}'::jsonb THEN
    PERFORM public.write_admin_audit('update_settings', 'settings', NULL, v_changes);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_stamp_role_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.role IS NOT DISTINCT FROM OLD.role)
     OR NOT public.admin_decision_applies() THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot change your own roles';
  END IF;
  PERFORM public.write_admin_audit('change_role', 'user', NEW.user_id,
    jsonb_build_object('role', NEW.role, 'from', OLD.status, 'to', NEW.status));
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_stamp_bank_account_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_stamp_dispute_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_stamp_flag_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_stamp_kyc_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_stamp_settings_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_stamp_role_update() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER rider_bank_accounts_admin_stamp
  BEFORE UPDATE OF status ON public.rider_bank_accounts
  FOR EACH ROW EXECUTE FUNCTION public.admin_stamp_bank_account_update();
CREATE TRIGGER order_payment_disputes_admin_stamp
  BEFORE UPDATE OF status ON public.order_payment_disputes
  FOR EACH ROW EXECUTE FUNCTION public.admin_stamp_dispute_update();
CREATE TRIGGER admin_review_flags_admin_stamp
  BEFORE UPDATE OF resolved_at ON public.admin_review_flags
  FOR EACH ROW EXECUTE FUNCTION public.admin_stamp_flag_update();
CREATE TRIGGER rider_details_admin_stamp
  BEFORE UPDATE OF kyc_status ON public.rider_details
  FOR EACH ROW EXECUTE FUNCTION public.admin_stamp_kyc_update();
CREATE TRIGGER app_settings_admin_stamp
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.admin_stamp_settings_update();
CREATE TRIGGER user_roles_admin_stamp
  BEFORE UPDATE OF status, role ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.admin_stamp_role_update();

-- ---------------------------------------------------------------------------
-- 5a. KYC photos: readable by an admin only during a logged 2-minute grant
-- ---------------------------------------------------------------------------
CREATE TABLE public.admin_kyc_grants (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id uuid NOT NULL REFERENCES public.profiles (id),
  rider_id uuid NOT NULL REFERENCES public.profiles (id),
  expires_at timestamptz NOT NULL
);
CREATE INDEX admin_kyc_grants_lookup_idx ON public.admin_kyc_grants (admin_id, rider_id, expires_at);
ALTER TABLE public.admin_kyc_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_kyc_grants FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_has_kyc_grant(p_folder text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_admin() AND EXISTS (
    SELECT 1 FROM public.admin_kyc_grants g
     WHERE g.admin_id = auth.uid() AND g.rider_id::text = p_folder AND g.expires_at > now());
$$;
REVOKE ALL ON FUNCTION public.admin_has_kyc_grant(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_has_kyc_grant(text) TO authenticated;

DROP POLICY rider_kyc_read_own_or_admin ON storage.objects;
CREATE POLICY rider_kyc_read_own_or_granted
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'rider-kyc'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR public.admin_has_kyc_grant((storage.foldername(name))[1])
    )
  );

-- ---------------------------------------------------------------------------
-- 5b. Bank accounts: riders read their own; admins through the functions below
-- ---------------------------------------------------------------------------
DROP POLICY rider_bank_accounts_select_own_or_admin ON public.rider_bank_accounts;
CREATE POLICY rider_bank_accounts_select_own
  ON public.rider_bank_accounts FOR SELECT TO authenticated
  USING (rider_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------
-- 6. Dashboard functions (admin with the authenticator step only)
-- ---------------------------------------------------------------------------
-- Every dash_* function starts here: admin check, and marks the action as audited.
CREATE OR REPLACE FUNCTION public.dash_guard()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only';
  END IF;
  PERFORM set_config('dispatch.dash_audited', statement_timestamp()::text, true);
  RETURN auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.dash_guard() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.dash_not_own_order(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.order_party(p_order_id, auth.uid()) THEN
    RAISE EXCEPTION 'You cannot act on your own order';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.dash_not_own_order(uuid) FROM PUBLIC, anon, authenticated;

-- Who am I? Works before the authenticator step too, so the dashboard can ask for it.
CREATE OR REPLACE FUNCTION public.dash_whoami()
RETURNS TABLE (admin_id uuid, display_name text, admin_role_active boolean, authenticator_done boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid(),
         public.admin_identity(),
         EXISTS (SELECT 1 FROM public.user_roles r
                  WHERE r.user_id = auth.uid() AND r.role = 'admin' AND r.status = 'active'),
         coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
   WHERE auth.uid() IS NOT NULL;
$$;

-- --- Overview ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dash_overview()
RETURNS TABLE (
  riders_awaiting_kyc integer, bank_accounts_pending integer, disputes_open integer,
  review_flags_open integer, riders_commission_due integer, delivered_unpaid integer,
  orders_stuck_searching integer, jobs_running_long integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.app_settings%ROWTYPE;
BEGIN
  PERFORM public.dash_guard();
  SELECT * INTO s FROM public.app_settings WHERE id = 1;
  RETURN QUERY SELECT
    (SELECT count(*)::integer FROM public.rider_details WHERE kyc_status = 'pending' AND submitted_at IS NOT NULL),
    (SELECT count(*)::integer FROM public.rider_bank_accounts WHERE status = 'pending'),
    (SELECT count(*)::integer FROM public.order_payment_disputes WHERE status = 'open'),
    (SELECT count(*)::integer FROM public.admin_review_flags WHERE resolved_at IS NULL),
    (SELECT count(*)::integer FROM public.commission_cycles WHERE status = 'due'),
    (SELECT count(*)::integer FROM public.orders
      WHERE status IN ('delivered', 'completed') AND payment_status <> 'paid'),
    (SELECT count(*)::integer FROM public.orders
      WHERE status IN ('created', 'rider_requested')
        AND coalesce(dispatch_started_at, created_at)
            < now() - make_interval(mins => s.dispatch_search_minutes + 5)),
    (SELECT count(*)::integer FROM public.orders
      WHERE status IN ('accepted', 'picked_up') AND accepted_at < now() - interval '3 hours');
END;
$$;

-- --- Riders and KYC -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dash_review_kyc(p_rider_id uuid, p_decision text, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reason text := NULLIF(btrim(coalesce(p_reason, '')), '');
BEGIN
  PERFORM public.dash_guard();
  IF p_rider_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot review your own verification';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Choose approve or reject';
  END IF;
  IF p_decision = 'rejected' AND v_reason IS NULL THEN
    RAISE EXCEPTION 'Give the rider a reason';
  END IF;
  IF v_reason IS NOT NULL AND (length(v_reason) > 300 OR regexp_replace(v_reason, '[\s.-]', '', 'g') ~ '[0-9]{7,}') THEN
    RAISE EXCEPTION 'Keep the reason short, with no phone or account numbers';
  END IF;

  UPDATE public.rider_details
     SET kyc_status = p_decision::public.kyc_status,
         rejection_reason = CASE WHEN p_decision = 'rejected' THEN v_reason ELSE NULL END
   WHERE user_id = p_rider_id
     AND (kyc_status = 'pending' OR (kyc_status = 'approved' AND p_decision = 'rejected'));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This rider is not waiting for a decision';
  END IF;
  PERFORM public.write_admin_audit(CASE p_decision WHEN 'approved' THEN 'approve_kyc' ELSE 'reject_kyc' END,
                                   'rider', p_rider_id, '{}'::jsonb);
END;
$$;

-- Logged, and opens a 2-minute window to create signed links for this rider's files.
CREATE OR REPLACE FUNCTION public.dash_open_kyc_photos(p_rider_id uuid)
RETURNS TABLE (id_photo_path text, selfie_path text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  IF NOT EXISTS (SELECT 1 FROM public.rider_details WHERE user_id = p_rider_id) THEN
    RAISE EXCEPTION 'Rider not found';
  END IF;
  DELETE FROM public.admin_kyc_grants WHERE expires_at < now() - interval '1 day';
  INSERT INTO public.admin_kyc_grants (admin_id, rider_id, expires_at)
  VALUES (auth.uid(), p_rider_id, now() + interval '2 minutes');
  PERFORM public.write_admin_audit('view_kyc_photos', 'kyc_photos', p_rider_id, '{}'::jsonb);
  RETURN QUERY SELECT rd.id_photo_path, rd.selfie_path FROM public.rider_details rd WHERE rd.user_id = p_rider_id;
END;
$$;

-- --- Bank accounts --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dash_list_bank_accounts(p_status text DEFAULT NULL, p_rider_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid, rider_id uuid, rider_name text, kyc_name text, bank_name text, account_masked text,
  account_name text, name_match text, status text, verified_name text, review_note text,
  reason text, created_at timestamptz, reviewed_at timestamptz, recorded_by text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  RETURN QUERY
    SELECT b.id, b.rider_id, p.full_name, rd.full_name, b.bank_name,
           '••••' || right(b.account_number, 4), b.account_name, b.name_match::text, b.status::text,
           b.verified_name, b.review_note, b.reason, b.created_at, b.reviewed_at, b.recorded_by
      FROM public.rider_bank_accounts b
      LEFT JOIN public.profiles p ON p.id = b.rider_id
      LEFT JOIN public.rider_details rd ON rd.user_id = b.rider_id
     WHERE (p_status IS NULL OR b.status::text = p_status)
       AND (p_rider_id IS NULL OR b.rider_id = p_rider_id)
     ORDER BY b.created_at DESC
     LIMIT 200;
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_reveal_bank_account(p_account_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_number text;
BEGIN
  PERFORM public.dash_guard();
  SELECT account_number INTO v_number FROM public.rider_bank_accounts WHERE id = p_account_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bank account not found';
  END IF;
  PERFORM public.write_admin_audit('view_bank_account', 'bank_account', p_account_id, '{}'::jsonb);
  RETURN v_number;
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_bank_account_rider(p_account_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rider uuid;
BEGIN
  SELECT rider_id INTO v_rider FROM public.rider_bank_accounts WHERE id = p_account_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bank account not found';
  END IF;
  IF v_rider = auth.uid() THEN
    RAISE EXCEPTION 'You cannot review your own bank account';
  END IF;
  RETURN v_rider;
END;
$$;
REVOKE ALL ON FUNCTION public.dash_bank_account_rider(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.dash_approve_bank_account(p_account_id uuid, p_verified_name text, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  PERFORM public.dash_bank_account_rider(p_account_id);
  PERFORM public.approve_rider_bank_account(p_account_id, p_verified_name, public.admin_identity(), p_note);
  PERFORM public.write_admin_audit('approve_bank_account', 'bank_account', p_account_id,
    jsonb_build_object('name_match', (SELECT verified_name_match::text FROM public.rider_bank_accounts WHERE id = p_account_id)));
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_reject_bank_account(p_account_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  PERFORM public.dash_bank_account_rider(p_account_id);
  PERFORM public.reject_rider_bank_account(p_account_id, p_reason, public.admin_identity());
  PERFORM public.write_admin_audit('reject_bank_account', 'bank_account', p_account_id, '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_revoke_bank_account(p_account_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  PERFORM public.dash_bank_account_rider(p_account_id);
  PERFORM public.revoke_rider_bank_account(p_account_id, p_reason, public.admin_identity());
  PERFORM public.write_admin_audit('revoke_bank_account', 'bank_account', p_account_id, '{}'::jsonb);
END;
$$;

-- --- Orders ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dash_confirm_payment(p_order_id uuid, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  PERFORM public.dash_not_own_order(p_order_id);
  PERFORM public.admin_confirm_payment(p_order_id, p_note, public.admin_identity());
  PERFORM public.write_admin_audit('confirm_payment', 'order', p_order_id, '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_complete_delivery(p_order_id uuid, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  PERFORM public.dash_not_own_order(p_order_id);
  PERFORM public.admin_complete_delivery(p_order_id, p_note, public.admin_identity());
  PERFORM public.write_admin_audit('complete_delivery', 'order', p_order_id, '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_mark_arrived_at_dropoff(p_order_id uuid, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  PERFORM public.dash_not_own_order(p_order_id);
  PERFORM public.admin_mark_arrived_at_dropoff(p_order_id, p_note, public.admin_identity());
  PERFORM public.write_admin_audit('arrived_dropoff', 'order', p_order_id, '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_cancel_order(p_order_id uuid, p_on_behalf_of text, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  PERFORM public.dash_not_own_order(p_order_id);
  PERFORM public.admin_cancel_order(p_order_id, p_on_behalf_of, p_reason, public.admin_identity());
  PERFORM public.write_admin_audit('admin_cancel', 'order', p_order_id,
                                   jsonb_build_object('on_behalf_of', p_on_behalf_of));
END;
$$;

-- --- Disputes ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dash_open_payment_dispute(p_order_id uuid, p_raised_as text, p_reason text, p_details text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM public.dash_guard();
  PERFORM public.dash_not_own_order(p_order_id);
  v_id := public.admin_open_payment_dispute(p_order_id, p_raised_as, p_reason, p_details, public.admin_identity());
  PERFORM public.write_admin_audit('open_dispute', 'dispute', v_id, jsonb_build_object('order_id', p_order_id));
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_resolve_payment_dispute(p_dispute_id uuid, p_outcome text, p_found_false boolean, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order uuid;
BEGIN
  PERFORM public.dash_guard();
  SELECT order_id INTO v_order FROM public.order_payment_disputes WHERE id = p_dispute_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dispute not found';
  END IF;
  PERFORM public.dash_not_own_order(v_order);
  PERFORM public.resolve_payment_dispute(p_dispute_id, p_outcome, p_found_false, p_note, public.admin_identity());
  PERFORM public.write_admin_audit('resolve_dispute', 'dispute', p_dispute_id,
    jsonb_build_object('outcome', p_outcome, 'found_false', p_found_false));
END;
$$;

-- --- Commission -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dash_commission_owed()
RETURNS TABLE (
  rider_id uuid, full_name text, plate_number text, balance_kobo bigint, cycle_id uuid,
  cycle_no integer, cycle_status text, trip_count integer, trips_required integer, reference_code text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  RETURN QUERY
    SELECT rd.user_id, rd.full_name, rd.plate_number, public.rider_commission_balance(rd.user_id),
           c.id, c.cycle_no, c.status::text, c.trip_count, c.trips_required, c.reference_code
      FROM public.rider_details rd
      LEFT JOIN LATERAL (
        SELECT * FROM public.commission_cycles cc
         WHERE cc.rider_id = rd.user_id AND cc.status IN ('open', 'due')
         ORDER BY cc.cycle_no DESC LIMIT 1) c ON true
     WHERE public.rider_commission_balance(rd.user_id) <> 0 OR c.status = 'due'
     ORDER BY (c.status = 'due') DESC, public.rider_commission_balance(rd.user_id) DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_record_commission_payment(
  p_reference_code text, p_amount_kobo bigint, p_bank_reference text, p_paid_at timestamptz, p_note text
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rider uuid;
  v_balance bigint;
BEGIN
  PERFORM public.dash_guard();
  SELECT rider_id INTO v_rider FROM public.commission_cycles WHERE reference_code = upper(btrim(p_reference_code));
  IF v_rider = auth.uid() THEN
    RAISE EXCEPTION 'You cannot record or reverse your own commission';
  END IF;
  v_balance := public.record_commission_payment(p_reference_code, p_amount_kobo, p_bank_reference, p_paid_at,
                                                public.admin_identity(), p_note);
  PERFORM public.write_admin_audit('record_commission_payment', 'commission_cycle',
    (SELECT id FROM public.commission_cycles WHERE reference_code = upper(btrim(p_reference_code))),
    jsonb_build_object('amount_kobo', p_amount_kobo, 'rider_id', v_rider));
  RETURN v_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_reverse_commission_entry(p_entry_id uuid, p_reason text)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rider uuid;
  v_balance bigint;
BEGIN
  PERFORM public.dash_guard();
  SELECT rider_id INTO v_rider FROM public.commission_entries WHERE id = p_entry_id;
  IF v_rider = auth.uid() THEN
    RAISE EXCEPTION 'You cannot record or reverse your own commission';
  END IF;
  v_balance := public.reverse_commission_entry(p_entry_id, p_reason, public.admin_identity());
  PERFORM public.write_admin_audit('reverse_commission_entry', 'commission_entry', p_entry_id,
    jsonb_build_object('rider_id', v_rider));
  RETURN v_balance;
END;
$$;

-- --- Review flags ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dash_resolve_review_flag(p_flag_id uuid, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  IF (SELECT user_id FROM public.admin_review_flags WHERE id = p_flag_id) = auth.uid() THEN
    RAISE EXCEPTION 'You cannot resolve a flag about yourself';
  END IF;
  PERFORM public.resolve_review_flag(p_flag_id, p_note, public.admin_identity());
  PERFORM public.write_admin_audit('resolve_review_flag', 'review_flag', p_flag_id, '{}'::jsonb);
END;
$$;

-- --- Settings, service areas, company account -------------------------------------------
-- The allowed ranges, read from the table's own checks (the dashboard shows them).
CREATE OR REPLACE FUNCTION public.dash_settings_checks()
RETURNS TABLE (constraint_name text, definition text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  RETURN QUERY
    SELECT c.conname::text, pg_get_constraintdef(c.oid)
      FROM pg_catalog.pg_constraint c
     WHERE c.conrelid = 'public.app_settings'::regclass AND c.contype = 'c';
END;
$$;

-- p_changes: {"setting_name": value, ...}. Only existing settings columns; the table's
-- checks enforce the ranges. Old and new values go in the audit log.
CREATE OR REPLACE FUNCTION public.dash_update_settings(p_changes jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  k text;
  v jsonb;
  v_type text;
  v_old text;
  v_log jsonb := '{}'::jsonb;
BEGIN
  PERFORM public.dash_guard();
  IF p_changes IS NULL OR jsonb_typeof(p_changes) <> 'object' OR p_changes = '{}'::jsonb THEN
    RAISE EXCEPTION 'Nothing to change';
  END IF;
  FOR k, v IN SELECT * FROM jsonb_each(p_changes) LOOP
    SELECT data_type INTO v_type FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'app_settings' AND column_name = k
       AND column_name NOT IN ('id', 'updated_at');
    IF v_type IS NULL THEN
      RAISE EXCEPTION 'Unknown setting';
    END IF;
    IF (v_type = 'boolean' AND jsonb_typeof(v) <> 'boolean')
       OR (v_type IN ('integer', 'bigint') AND (jsonb_typeof(v) <> 'number' OR v::text !~ '^-?[0-9]+$')) THEN
      RAISE EXCEPTION 'Wrong type for a setting';
    END IF;
    EXECUTE format('SELECT %I::text FROM public.app_settings WHERE id = 1', k) INTO v_old;
    EXECUTE format('UPDATE public.app_settings SET %I = $1::%s, updated_at = now() WHERE id = 1', k,
                   CASE v_type WHEN 'boolean' THEN 'boolean' WHEN 'bigint' THEN 'bigint' ELSE 'integer' END)
      USING v #>> '{}';
    v_log := v_log || jsonb_build_object(k, jsonb_build_object('from', v_old, 'to', v #>> '{}'));
  END LOOP;
  PERFORM public.write_admin_audit('update_settings', 'settings', NULL, v_log);
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_save_service_area(
  p_id uuid, p_name text, p_center_lat double precision, p_center_lng double precision,
  p_radius_m integer, p_active boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM public.dash_guard();
  IF p_name IS NULL OR btrim(p_name) = '' OR length(p_name) > 80 THEN
    RAISE EXCEPTION 'Give the area a short name';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.service_areas (name, center_lat, center_lng, radius_m, active)
    VALUES (btrim(p_name), p_center_lat, p_center_lng, p_radius_m, coalesce(p_active, true))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.service_areas
       SET name = btrim(p_name), center_lat = p_center_lat, center_lng = p_center_lng,
           radius_m = p_radius_m, active = coalesce(p_active, active)
     WHERE id = p_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Service area not found';
    END IF;
  END IF;
  PERFORM public.write_admin_audit('save_service_area', 'service_area', v_id,
    jsonb_build_object('radius_m', p_radius_m, 'active', p_active));
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.dash_set_company_payment_account(p_bank_name text, p_account_number text, p_account_name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.dash_guard();
  PERFORM public.set_company_payment_account(p_bank_name, p_account_number, p_account_name, public.admin_identity());
  PERFORM public.write_admin_audit('change_company_account', 'company_account', NULL, '{}'::jsonb);
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Sign-in throttle (called by the dashboard server before sending or checking a code)
--    Codes are sent only to active admins; the dashboard shows the same message either
--    way. No phone numbers or IP addresses are stored: the IP arrives as an HMAC made by
--    the dashboard server with its own secret.
--    Only the dashboard server can use these functions: every call must carry the gate
--    key (Vault secret 'dash_gate_key', the same value as the server-only environment
--    variable DASHBOARD_GATE_KEY). Without it they return false or nothing and write
--    nothing, so a signed-out caller with the public anon key learns nothing, not even
--    whether a number belongs to an admin. If the Vault secret is missing, nobody can
--    sign in to the dashboard (fails closed).
--    Limits, per 15 minutes:
--      - per IP: 20 attempts of any kind;
--      - per admin AND IP: 5 code requests, 5 wrong codes (a stranger locks only their
--        own address, not the admin);
--      - per admin from all addresses: 15 code requests, 15 wrong codes (a ceiling
--        against many addresses; an admin locked this way is unlocked from the SQL
--        Editor, see docs/admin-dashboard.md).
-- ---------------------------------------------------------------------------
CREATE TABLE public.admin_signin_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL CHECK (kind IN ('request', 'verify_fail')),
  admin_user_id uuid REFERENCES public.profiles (id),
  ip_hash text NOT NULL CHECK (ip_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX admin_signin_attempts_ip_idx ON public.admin_signin_attempts (ip_hash, at);
CREATE INDEX admin_signin_attempts_admin_idx ON public.admin_signin_attempts (admin_user_id, kind, at);
ALTER TABLE public.admin_signin_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_signin_attempts FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.dash_signin_admin_id(p_phone text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id FROM public.profiles p
    JOIN public.user_roles r ON r.user_id = p.id AND r.role = 'admin' AND r.status = 'active'
   WHERE p.phone = p_phone
   LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.dash_signin_admin_id(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.dash_signin_count(p_admin uuid, p_ip_hash text, p_kind text)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT count(*)::integer FROM public.admin_signin_attempts
   WHERE admin_user_id = p_admin AND kind = p_kind AND at > now() - interval '15 minutes'
     AND (p_ip_hash IS NULL OR ip_hash = p_ip_hash);
$$;
REVOKE ALL ON FUNCTION public.dash_signin_count(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- Compares hashes, so the time taken doesn't depend on how much of the key matches.
CREATE OR REPLACE FUNCTION public.dash_gate_key_ok(p_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_key IS NOT NULL AND length(p_key) >= 32 AND EXISTS (
    SELECT 1 FROM vault.decrypted_secrets s
     WHERE s.name = 'dash_gate_key'
       AND extensions.digest(s.decrypted_secret, 'sha256') = extensions.digest(p_key, 'sha256'));
$$;
REVOKE ALL ON FUNCTION public.dash_gate_key_ok(text) FROM PUBLIC, anon, authenticated;

-- p_kind 'request': may a code be sent? Records the attempt. 'verify': may a code be
-- checked? Returns only true or false: false for unknown numbers, non-admins, bad
-- input and limits alike.
CREATE OR REPLACE FUNCTION public.dash_signin_gate(p_gate_key text, p_phone text, p_ip_hash text, p_kind text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid;
BEGIN
  IF NOT public.dash_gate_key_ok(p_gate_key) THEN
    RETURN false;
  END IF;
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[0-9a-f]{64}$' OR p_kind IS NULL OR p_kind NOT IN ('request', 'verify') THEN
    RETURN false;
  END IF;
  DELETE FROM public.admin_signin_attempts WHERE at < now() - interval '1 day';
  v_admin := public.dash_signin_admin_id(p_phone);

  IF (SELECT count(*) FROM public.admin_signin_attempts
       WHERE ip_hash = p_ip_hash AND at > now() - interval '15 minutes') >= 20 THEN
    RETURN false;
  END IF;

  IF p_kind = 'verify' THEN
    RETURN v_admin IS NOT NULL
       AND public.dash_signin_count(v_admin, p_ip_hash, 'verify_fail') < 5
       AND public.dash_signin_count(v_admin, NULL, 'verify_fail') < 15;
  END IF;

  INSERT INTO public.admin_signin_attempts (kind, admin_user_id, ip_hash) VALUES ('request', v_admin, p_ip_hash);
  RETURN v_admin IS NOT NULL
     AND public.dash_signin_count(v_admin, p_ip_hash, 'request') <= 5
     AND public.dash_signin_count(v_admin, NULL, 'request') <= 15;
END;
$$;

-- Records a wrong code. Returns nothing, so it tells the caller nothing.
CREATE OR REPLACE FUNCTION public.dash_signin_failed(p_gate_key text, p_phone text, p_ip_hash text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.dash_gate_key_ok(p_gate_key) OR p_ip_hash IS NULL OR p_ip_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN;
  END IF;
  DELETE FROM public.admin_signin_attempts WHERE at < now() - interval '1 day';
  INSERT INTO public.admin_signin_attempts (kind, admin_user_id, ip_hash)
  VALUES ('verify_fail', public.dash_signin_admin_id(p_phone), p_ip_hash);
END;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.dash_whoami() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_overview() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_review_kyc(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_open_kyc_photos(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_list_bank_accounts(text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_reveal_bank_account(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_approve_bank_account(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_reject_bank_account(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_revoke_bank_account(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_confirm_payment(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_complete_delivery(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_mark_arrived_at_dropoff(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_cancel_order(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_open_payment_dispute(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_resolve_payment_dispute(uuid, text, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_commission_owed() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_record_commission_payment(text, bigint, text, timestamptz, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_reverse_commission_entry(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_resolve_review_flag(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_settings_checks() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_update_settings(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_save_service_area(uuid, text, double precision, double precision, integer, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_set_company_payment_account(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dash_signin_gate(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.dash_signin_failed(text, text, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.dash_whoami() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_review_kyc(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_open_kyc_photos(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_list_bank_accounts(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_reveal_bank_account(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_approve_bank_account(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_reject_bank_account(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_revoke_bank_account(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_confirm_payment(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_complete_delivery(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_mark_arrived_at_dropoff(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_cancel_order(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_open_payment_dispute(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_resolve_payment_dispute(uuid, text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_commission_owed() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_record_commission_payment(text, bigint, text, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_reverse_commission_entry(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_resolve_review_flag(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_settings_checks() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_update_settings(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_save_service_area(uuid, text, double precision, double precision, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dash_set_company_payment_account(text, text, text) TO authenticated;
-- Before sign-in the dashboard server has no session: anon may only ask the throttle.
GRANT EXECUTE ON FUNCTION public.dash_signin_gate(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dash_signin_failed(text, text, text) TO anon, authenticated;
