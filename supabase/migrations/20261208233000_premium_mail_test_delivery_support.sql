-- Permit a broker-authenticated relay test without inventing a mission reference.
alter table public.premium_mail_outbox
  alter column mission_id drop not null;

alter table public.premium_mail_outbox
  add column if not exists mail_type text not null default 'mission'
    check (mail_type in ('mission', 'test'));

alter table public.premium_mail_outbox
  add constraint premium_mail_outbox_test_mission_consistency
  check (
    (mail_type = 'test' and mission_id is null)
    or
    (mail_type = 'mission' and mission_id is not null)
  );
