-- Automatically stamp broker ownership on broker-authenticated mission writes.
-- Non-broker intake/service workflows may still create an unassigned mission;
-- a service-role workflow must explicitly provide broker_id when ownership is known.
create unique index if not exists brokers_auth_user_id_unique_idx
  on public.brokers (auth_user_id)
  where auth_user_id is not null;

create or replace function public.set_mission_broker_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auth_user_id uuid;
  v_broker_id uuid;
begin
  v_auth_user_id := auth.uid();

  if v_auth_user_id is null then
    return new;
  end if;

  select b.id
    into v_broker_id
  from public.brokers b
  where b.auth_user_id = v_auth_user_id;

  if v_broker_id is null then
    if new.broker_id is not null then
      raise exception 'MISSION_BROKER_PROFILE_REQUIRED';
    end if;
    return new;
  end if;

  if new.broker_id is null then
    new.broker_id := v_broker_id;
  elsif new.broker_id <> v_broker_id then
    raise exception 'MISSION_BROKER_OWNERSHIP_MISMATCH';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_set_mission_broker_owner on public.missions;
create trigger trg_set_mission_broker_owner
before insert or update of broker_id
on public.missions
for each row
execute function public.set_mission_broker_owner();

revoke all on function public.set_mission_broker_owner() from public, anon;
grant execute on function public.set_mission_broker_owner() to authenticated, service_role;
