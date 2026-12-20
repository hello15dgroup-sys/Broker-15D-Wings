-- Broker mission-code credit ledger foundation.
-- Service-role only: the Broker Worker authenticates users and enforces broker scope.
create table if not exists public.broker_quote_usage (
  broker_id uuid primary key references public.brokers(id) on delete cascade,
  quotes_used integer not null default 0 check (quotes_used >= 0),
  quote_limit integer not null default 30 check (quote_limit >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.broker_quote_events (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  actor_auth_user_id uuid references auth.users(id) on delete set null,
  quote_id uuid not null,
  quote_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists broker_quote_events_broker_created_idx
  on public.broker_quote_events (broker_id, created_at desc);

create unique index if not exists broker_quote_events_quote_id_uidx
  on public.broker_quote_events (quote_id);

alter table public.broker_quote_usage enable row level security;
alter table public.broker_quote_events enable row level security;

revoke all on table public.broker_quote_usage from anon, authenticated;
revoke all on table public.broker_quote_events from anon, authenticated;
grant all on table public.broker_quote_usage to service_role;
grant all on table public.broker_quote_events to service_role;
