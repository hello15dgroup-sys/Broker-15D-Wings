-- Establish broker ownership as a real UUID relationship.
-- Existing rows are NULL; no ownership is inferred or backfilled here.
alter table public.missions
  alter column broker_id type uuid
  using nullif(broker_id, '')::uuid;

create index if not exists missions_broker_id_idx
  on public.missions (broker_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.missions'::regclass
      and conname = 'missions_broker_id_fkey'
  ) then
    alter table public.missions
      add constraint missions_broker_id_fkey
      foreign key (broker_id)
      references public.brokers(id)
      on update cascade
      on delete restrict;
  end if;
end $$;

comment on column public.missions.broker_id is
  'Owning broker UUID; references public.brokers.id. NULL legacy rows remain unassigned until ownership is verified.';
