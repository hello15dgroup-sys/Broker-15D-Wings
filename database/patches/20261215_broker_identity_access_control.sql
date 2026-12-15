-- 15D Wings: Broker identity, organisation membership and VIP mission attribution
-- Applied to Supabase project mhplukffgcxiorpfunyy on 2026-12-15.
-- Follow-up hardening is also recorded in Supabase migration
-- 20261215180251_broker_identity_password_and_audit_hardening.
-- Keep this patch with the broker application source so the live database changes
-- are reproducible. Existing broker/team/ticket tables and indexes are prerequisites.

BEGIN;

ALTER TABLE public.broker_team_members
  ADD COLUMN IF NOT EXISTS password_set_at timestamptz;

-- Organisation invitees must not receive an individual broker principal from the
-- auth.users trigger. Their authority comes exclusively from broker_team_members.
CREATE OR REPLACE FUNCTION public.handle_new_broker()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
BEGIN
  IF COALESCE(NEW.raw_user_meta_data->>'broker_invitation', 'false') = 'true' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.brokers (
    auth_user_id, email, full_name, company_name, agency_name,
    organization, legal_first_name, is_verified
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', SPLIT_PART(NEW.email, '@', 1)),
    '15D Wings for Brokers',
    '15D Wings for Brokers',
    '15D Wings for Brokers',
    COALESCE(NEW.raw_user_meta_data->>'legal_first_name', SPLIT_PART(NEW.email, '@', 1)),
    FALSE
  )
  -- Never claim an existing broker profile by email. Existing records require
  -- an explicit platform-admin identity-linking process.
  ON CONFLICT (email) DO NOTHING;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'handle_new_broker notice: %', SQLERRM;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.handle_new_broker() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_broker() TO service_role;

-- A user with an organisation membership is evaluated as that employee first.
-- Ambiguous, revoked or inactive memberships never fall back to a shadow broker row.
CREATE OR REPLACE FUNCTION public.current_broker_access()
RETURNS TABLE (
  broker_id uuid,
  user_id uuid,
  team_member_id uuid,
  is_team_admin boolean,
  can_create_missions boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $function$
  WITH membership_count AS (
    SELECT count(*)::integer AS total
    FROM public.broker_team_members tm
    WHERE tm.auth_user_id = auth.uid()
  ),
  member_access AS (
    SELECT b.id AS broker_id, auth.uid() AS user_id, tm.id AS team_member_id,
           tm.team_admin AS is_team_admin, tm.can_create_missions
    FROM public.broker_team_members tm
    JOIN public.brokers b ON b.id = tm.broker_id
    CROSS JOIN membership_count mc
    WHERE mc.total = 1
      AND tm.auth_user_id = auth.uid()
      AND tm.is_active = true
      AND tm.member_status = 'ACTIVE'
      AND tm.password_set_at IS NOT NULL
      AND b.platform_access_status = 'ACTIVE'
  ),
  principal_access AS (
    SELECT b.id AS broker_id, auth.uid() AS user_id, NULL::uuid AS team_member_id,
           true AS is_team_admin, true AS can_create_missions
    FROM public.brokers b
    CROSS JOIN membership_count mc
    WHERE mc.total = 0
      AND b.auth_user_id = auth.uid()
      AND b.platform_access_status = 'ACTIVE'
  )
  SELECT * FROM member_access
  UNION ALL
  SELECT * FROM principal_access
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.current_broker_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_broker_access() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_current_broker_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_broker_admin(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_current_broker_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_broker_member(uuid) TO authenticated, service_role;

-- Employees can read their own membership; only organisation admins can read
-- the wider roster. Server-side team-management routes use service_role.
DROP POLICY IF EXISTS "Broker team members can read own organisation roster"
ON public.broker_team_members;

DROP POLICY IF EXISTS "Broker users can read own membership and admins can read roster"
ON public.broker_team_members;

CREATE POLICY "Broker users can read own membership and admins can read roster"
ON public.broker_team_members
FOR SELECT
TO authenticated
USING (
  (select auth.uid()) = auth_user_id
  OR public.is_current_broker_admin(broker_id)
);

-- This implementation supports one organisation per employee identity. Enforce
-- the same invariant in Postgres so a second membership cannot create ambiguity.
CREATE UNIQUE INDEX IF NOT EXISTS broker_team_members_auth_user_unique_idx
ON public.broker_team_members (auth_user_id)
WHERE auth_user_id IS NOT NULL;

-- The existing broker_team_members_broker_email_lower_uidx already enforces
-- case-insensitive email uniqueness within an organisation.

-- Broker attribution is always revalidated at the point of mission login.
-- The API calls this RPC using service_role; browser roles must not invoke it.
CREATE OR REPLACE FUNCTION public.attribute_mission_to_broker(
  p_mission_id text,
  p_broker_id uuid,
  p_actor_auth_user_id uuid,
  p_team_member_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  v_existing_broker_id uuid;
  v_existing_actor_id uuid;
  v_existing_team_member_id uuid;
  v_was_already_attributed boolean := false;
BEGIN
  IF p_mission_id IS NULL OR length(trim(p_mission_id)) = 0
     OR p_broker_id IS NULL OR p_actor_auth_user_id IS NULL THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.brokers b
    WHERE b.id = p_broker_id AND b.platform_access_status = 'ACTIVE'
  ) THEN
    RETURN false;
  END IF;

  IF p_team_member_id IS NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.brokers b
      WHERE b.id = p_broker_id AND b.auth_user_id = p_actor_auth_user_id
    ) THEN
      RETURN false;
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM public.broker_team_members tm
      WHERE tm.id = p_team_member_id
        AND tm.broker_id = p_broker_id
        AND tm.auth_user_id = p_actor_auth_user_id
        AND tm.is_active = true
        AND tm.member_status = 'ACTIVE'
        AND tm.password_set_at IS NOT NULL
        AND tm.can_create_missions = true
    ) THEN
      RETURN false;
    END IF;
  END IF;

  SELECT m.broker_id, m.created_by_user_id, m.created_by_broker_team_member_id
  INTO v_existing_broker_id, v_existing_actor_id, v_existing_team_member_id
  FROM public.missions m
  WHERE m.id = p_mission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_existing_broker_id IS NOT NULL THEN
    IF v_existing_broker_id <> p_broker_id THEN
      RETURN false;
    END IF;

    v_was_already_attributed := true;

    UPDATE public.missions
    SET created_by_user_id = COALESCE(v_existing_actor_id, p_actor_auth_user_id),
        created_by_broker_team_member_id = COALESCE(v_existing_team_member_id, p_team_member_id),
        updated_at = now()
    WHERE id = p_mission_id;
  ELSE
    UPDATE public.missions
    SET broker_id = p_broker_id,
        created_by_user_id = p_actor_auth_user_id,
        created_by_broker_team_member_id = p_team_member_id,
        updated_at = now()
    WHERE id = p_mission_id AND broker_id IS NULL;

    IF NOT FOUND THEN
      RETURN false;
    END IF;
  END IF;

  INSERT INTO public.broker_access_audit (
    broker_id, actor_auth_user_id, subject_auth_user_id,
    team_member_id, event_type, event_details
  ) VALUES (
    p_broker_id, p_actor_auth_user_id, p_actor_auth_user_id,
    p_team_member_id,
    CASE WHEN v_was_already_attributed
      THEN 'MISSION_ACCESS_AUTHENTICATED_BY_BROKER'
      ELSE 'MISSION_ATTRIBUTED_ON_AUTHENTICATED_CLIENT_LOGIN'
    END,
    jsonb_build_object(
      'mission_id', p_mission_id,
      'existing_broker_attribution', v_was_already_attributed
    )
  );

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.attribute_mission_to_broker(text, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attribute_mission_to_broker(text, uuid, uuid, uuid) TO service_role;

-- Broker access audit is append-only, including for service-role application paths.
CREATE OR REPLACE FUNCTION public.prevent_broker_access_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
BEGIN
  RAISE EXCEPTION 'BROKER_ACCESS_AUDIT_APPEND_ONLY';
END;
$function$;

DROP TRIGGER IF EXISTS trg_broker_access_audit_append_only ON public.broker_access_audit;
CREATE TRIGGER trg_broker_access_audit_append_only
BEFORE UPDATE OR DELETE ON public.broker_access_audit
FOR EACH ROW EXECUTE FUNCTION public.prevent_broker_access_audit_mutation();

REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.broker_access_audit FROM PUBLIC, anon, authenticated, service_role;

-- Ticket redemption atomically marks a ticket as used and records its audit event.
-- A concurrent replay cannot redeem the same ticket twice.
CREATE OR REPLACE FUNCTION public.redeem_broker_mission_launch_ticket(
  p_token_hash text,
  p_audience text,
  p_origin text
)
RETURNS TABLE (
  redeemed_broker_id uuid,
  redeemed_auth_user_id uuid,
  redeemed_team_member_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  v_ticket public.broker_mission_launch_tickets%ROWTYPE;
BEGIN
  UPDATE public.broker_mission_launch_tickets t
  SET redeemed_at = now()
  FROM public.brokers b
  WHERE t.token_hash = p_token_hash
    AND t.audience = p_audience
    AND t.origin = p_origin
    AND t.broker_id = b.id
    AND t.expires_at > now()
    AND t.redeemed_at IS NULL
    AND t.revoked_at IS NULL
    AND b.platform_access_status = 'ACTIVE'
    AND (
      (t.team_member_id IS NULL AND b.auth_user_id = t.auth_user_id)
      OR EXISTS (
        SELECT 1
        FROM public.broker_team_members tm
        WHERE tm.id = t.team_member_id
          AND tm.broker_id = t.broker_id
          AND tm.auth_user_id = t.auth_user_id
          AND tm.is_active = true
          AND tm.member_status = 'ACTIVE'
          AND tm.password_set_at IS NOT NULL
          AND tm.can_create_missions = true
      )
    )
  RETURNING t.* INTO v_ticket;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO public.broker_access_audit (
    broker_id, actor_auth_user_id, subject_auth_user_id,
    team_member_id, event_type, event_details
  ) VALUES (
    v_ticket.broker_id, v_ticket.auth_user_id, v_ticket.auth_user_id,
    v_ticket.team_member_id, 'BROKER_MISSION_LAUNCH_TICKET_REDEEMED',
    jsonb_build_object('audience', v_ticket.audience)
  );

  RETURN QUERY SELECT v_ticket.broker_id, v_ticket.auth_user_id, v_ticket.team_member_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.redeem_broker_mission_launch_ticket(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_broker_mission_launch_ticket(text, text, text) TO service_role;

COMMIT;
