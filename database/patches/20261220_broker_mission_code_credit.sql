-- Mission-code issuance is the billable broker action.
-- Preliminary aircraft estimates and feasibility checks do not consume a credit.
-- The per-broker row lock plus mission-code lookup makes retries idempotent.

create unique index if not exists broker_quote_events_mission_code_uidx
  on public.broker_quote_events (broker_id, (lower(quote_snapshot ->> 'mission_code')))
  where quote_snapshot ? 'mission_code';

-- Previous usage counted estimates, not mission-code issuance. Preserve the
-- historical quote events for audit, but rebuild each balance from actual
-- mission-code events so old estimate charges do not consume the new allowance.
update public.broker_quote_usage u
set quotes_used = (
  select count(*)::integer
  from public.broker_quote_events e
  where e.broker_id = u.broker_id
    and e.quote_snapshot ? 'mission_code'
),
updated_at = now();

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
  mission_code text;
begin
  mission_code := nullif(lower(trim(coalesce(p_quote_snapshot ->> 'mission_code', ''))), '');

  insert into public.broker_quote_usage (broker_id, quotes_used, quote_limit)
  values (p_broker_id, 0, 30)
  on conflict (broker_id) do nothing;

  select u.quotes_used, u.quote_limit
    into current_used, current_limit
    from public.broker_quote_usage u
    where u.broker_id = p_broker_id
    for update;

  -- Replaying an already-issued mission code returns the current balance
  -- without consuming another credit.
  if mission_code is not null and exists (
    select 1
      from public.broker_quote_events e
      where e.broker_id = p_broker_id
        and lower(e.quote_snapshot ->> 'mission_code') = mission_code
  ) then
    return query select current_used, current_limit;
    return;
  end if;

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
