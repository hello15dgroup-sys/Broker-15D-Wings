-- 15D Wings™ Broker Mail Studio outbox constraints.
-- Applied to Supabase project mhplukffgcxiorpfunyy.
-- Supabase migration history: 20261216074158_broker_mail_type_check.
-- Adds broker introductions as a distinct mail type while preserving the
-- existing controlled delivery states and mission-reference consistency.

BEGIN;

ALTER TABLE public.premium_mail_outbox
  DROP CONSTRAINT IF EXISTS premium_mail_outbox_mail_type_check;

ALTER TABLE public.premium_mail_outbox
  ADD CONSTRAINT premium_mail_outbox_mail_type_check
  CHECK (mail_type = ANY (ARRAY['mission'::text, 'test'::text, 'broker_intro'::text]));

ALTER TABLE public.premium_mail_outbox
  DROP CONSTRAINT IF EXISTS premium_mail_outbox_test_mission_consistency;

ALTER TABLE public.premium_mail_outbox
  ADD CONSTRAINT premium_mail_outbox_test_mission_consistency
  CHECK (
    (mail_type = 'mission' AND mission_id IS NOT NULL)
    OR (mail_type IN ('test', 'broker_intro') AND mission_id IS NULL)
  );

COMMENT ON CONSTRAINT premium_mail_outbox_test_mission_consistency
  ON public.premium_mail_outbox
  IS 'Mission mail must reference a mission; test and broker introduction mail must not.';

COMMIT;
