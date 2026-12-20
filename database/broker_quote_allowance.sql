-- Broker aircraft discovery quote allowance.
-- Run once in the Supabase SQL editor. One allowance is shared by the broker account,
-- including its authorised team members. Only successful estimates consume a credit.

create table if not exists public.broker_quote_usage (
  broker_id uuid primary key references public.brokers(id) on delete cascade,
  quotes_used integer not null default 0 check (quotes_used >= 0),
  quote_limit integer not null default 30 check (quote_limit between 1 and 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.broker_quote_events (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete cascade,
  actor_auth_user_id uuid not null,
  quote_id uuid not null unique,
  quote_snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists broker_quote_events_broker_created_idx
  on public.broker_quote_events (broker_id, created_at desc);

create or replace function public.broker_consume_quote_credit(
  p_broker_id uuid,
  p_actor_auth_user_id uuid,
  p_quote_id uuid,
  p_quote_snapshot jsonb
) returns table(quotes_used integer, quote_limit integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  current_used integer;
  current_limit integer;
begin
  insert into public.broker_quote_usage (broker_id, quotes_used, quote_limit)
  values (p_broker_id, 0, 30)
  on conflict (broker_id) do nothing;

  select u.quotes_used, u.quote_limit
    into current_used, current_limit
    from public.broker_quote_usage u
    where u.broker_id = p_broker_id
    for update;

  if current_used >= current_limit then
    raise exception 'BROKER_QUOTE_LIMIT_REACHED' using errcode = 'P0001';
  end if;

  update public.broker_quote_usage
    set quotes_used = quotes_used + 1, updated_at = now()
    where broker_id = p_broker_id
    returning broker_quote_usage.quotes_used, broker_quote_usage.quote_limit
    into current_used, current_limit;

  insert into public.broker_quote_events (broker_id, actor_auth_user_id, quote_id, quote_snapshot)
  values (p_broker_id, p_actor_auth_user_id, p_quote_id, coalesce(p_quote_snapshot, '{}'::jsonb));

  return query select current_used, current_limit;
end;
$$;

revoke all on function public.broker_consume_quote_credit(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.broker_consume_quote_credit(uuid, uuid, uuid, jsonb) to service_role;

alter table public.broker_quote_usage enable row level security;
alter table public.broker_quote_events enable row level security;
