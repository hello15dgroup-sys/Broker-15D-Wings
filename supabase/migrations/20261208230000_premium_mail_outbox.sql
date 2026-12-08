-- Premium Mail Studio: durable request idempotency and provider audit state.
-- Apply only after reviewing against the target project's current schema.
create table if not exists public.premium_mail_outbox (
  request_id text primary key,
  user_id uuid not null,
  broker_id uuid not null,
  mission_id text not null,
  recipient_email text not null,
  payload_hash text not null,
  status text not null default 'processing'
    check (status in ('processing', 'accepted', 'rejected', 'deferred')),
  provider_response jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint premium_mail_outbox_request_id_format
    check (request_id ~ '^[A-Za-z0-9_-]{12,120}$'),
  constraint premium_mail_outbox_payload_hash_format
    check (payload_hash ~ '^[a-f0-9]{64}$')
);

create index if not exists premium_mail_outbox_user_created_idx
  on public.premium_mail_outbox (user_id, created_at desc);
create index if not exists premium_mail_outbox_mission_created_idx
  on public.premium_mail_outbox (mission_id, created_at desc);

alter table public.premium_mail_outbox enable row level security;

-- This table is accessed only by the trusted Cloudflare Worker using service_role.
-- No browser role receives direct access.
revoke all on table public.premium_mail_outbox from anon, authenticated, public;
grant select, insert, update on table public.premium_mail_outbox to service_role;

comment on table public.premium_mail_outbox is
  'Server-only Premium Mail Studio outbox. Stores idempotency keys and provider acceptance metadata, not message bodies or secrets.';
