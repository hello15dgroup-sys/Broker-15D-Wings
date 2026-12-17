-- Broker-owned financial infrastructure v1.
-- Additive only: no existing Ground Partner or Operator records are rewritten.
-- Stablecoin and country routes remain disabled until approved policy + provider configuration exists.

begin;

alter table public.financial_ledger_accounts
  add column if not exists broker_id uuid references public.brokers(id) on delete restrict;

alter table public.financial_ledger_accounts
  drop constraint if exists financial_ledger_accounts_owner_scope_check;
alter table public.financial_ledger_accounts
  drop constraint if exists financial_ledger_accounts_owner_identity_check;

alter table public.financial_ledger_accounts
  add constraint financial_ledger_accounts_owner_scope_check
  check (owner_scope in ('PLATFORM','PARTNER','PROVIDER','OPERATOR','BROKER'));
alter table public.financial_ledger_accounts
  add constraint financial_ledger_accounts_owner_identity_check
  check (
    (owner_scope = 'PLATFORM' and partner_id is null and provider_id is null and operator_id is null and broker_id is null)
    or (owner_scope = 'PARTNER' and partner_id is not null and provider_id is null and operator_id is null and broker_id is null)
    or (owner_scope = 'PROVIDER' and provider_id is not null and partner_id is null and operator_id is null and broker_id is null)
    or (owner_scope = 'OPERATOR' and operator_id is not null and partner_id is null and provider_id is null and broker_id is null)
    or (owner_scope = 'BROKER' and broker_id is not null and partner_id is null and provider_id is null and operator_id is null)
  );

create unique index if not exists financial_ledger_accounts_broker_asset_code_uq
  on public.financial_ledger_accounts (broker_id, asset_id, account_code)
  where owner_scope = 'BROKER';

alter table public.financial_journals
  drop constraint if exists financial_journals_source_type_check;
alter table public.financial_journals
  add constraint financial_journals_source_type_check
  check (source_type in (
    'PARTNER_COMMISSION','PARTNER_EXTERNAL_DEPOSIT','PARTNER_REFUND','PARTNER_ADJUSTMENT',
    'PARTNER_CONVERSION','PARTNER_WITHDRAWAL','PROVIDER_FEE','PROVIDER_SETTLEMENT',
    'REVERSAL','MANUAL_ADJUSTMENT','OPERATOR_MISSION_PAYABLE','OPERATOR_PAYOUT',
    'BROKER_MISSION_COLLECTION','BROKER_MARKUP_EARNED','BROKER_COMMISSION_EARNED','BROKER_COMMISSION_SETTLEMENT',
    'BROKER_WITHDRAWAL','BROKER_PAYOUT','BROKER_ADJUSTMENT','BROKER_CONVERSION'
  ));

create table if not exists public.broker_financial_profiles (
  broker_id uuid primary key references public.brokers(id) on delete restrict,
  legal_entity_type text not null default 'INDIVIDUAL'
    check (legal_entity_type in ('INDIVIDUAL','ORGANIZATION')),
  legal_name text,
  country_code char(2),
  tax_residency_country char(2),
  kyc_status text not null default 'NOT_STARTED'
    check (kyc_status in ('NOT_STARTED','PENDING','VERIFIED','REJECTED','EXPIRED','REVIEW_REQUIRED')),
  aml_status text not null default 'NOT_STARTED'
    check (aml_status in ('NOT_STARTED','PENDING','CLEAR','REVIEW_REQUIRED','REJECTED')),
  verification_provider text,
  provider_customer_reference text,
  verified_at timestamptz,
  profile_metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(profile_metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.broker_financial_accounts (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete restrict,
  provider_id uuid references public.financial_providers(id) on delete restrict,
  asset_id uuid not null references public.financial_assets(id) on delete restrict,
  network_id uuid references public.financial_networks(id) on delete restrict,
  account_kind text not null check (account_kind in (
    'FIAT_COLLECTION','VIRTUAL_BANK_ACCOUNT','STABLECOIN_COLLECTION',
    'CUSTODY_WALLET','BROKER_EARNINGS_WALLET'
  )),
  provider_customer_reference text,
  provider_account_reference text,
  provider_wallet_reference text,
  currency_code text not null,
  account_status text not null default 'PENDING'
    check (account_status in ('PENDING','PROVISIONING','ACTIVE','SUSPENDED','FAILED','CLOSED','UNKNOWN')),
  account_name text,
  account_number_masked text,
  bank_name text,
  wallet_address text,
  destination_tag text,
  custody_model text not null default 'UNKNOWN'
    check (custody_model in ('INDIVIDUAL_SUBACCOUNT','OMNIBUS_ALLOCATION','HYBRID','UNKNOWN','NOT_APPLICABLE')),
  is_default boolean not null default false,
  provider_metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(provider_metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((account_kind <> 'STABLECOIN_COLLECTION' and account_kind <> 'CUSTODY_WALLET') or network_id is not null),
  check ((account_kind <> 'VIRTUAL_BANK_ACCOUNT') or account_number_masked is not null),
  check ((account_kind not in ('STABLECOIN_COLLECTION','CUSTODY_WALLET')) or wallet_address is not null or account_status = 'PROVISIONING')
);
create index if not exists broker_financial_accounts_owner_idx
  on public.broker_financial_accounts (broker_id, account_status, account_kind);
create unique index if not exists broker_financial_accounts_provider_ref_uq
  on public.broker_financial_accounts (provider_id, provider_account_reference)
  where provider_id is not null and provider_account_reference is not null;

create table if not exists public.broker_financial_account_provisioning_requests (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete restrict,
  provider_id uuid not null references public.financial_providers(id) on delete restrict,
  asset_id uuid not null references public.financial_assets(id) on delete restrict,
  network_id uuid references public.financial_networks(id) on delete restrict,
  account_kind text not null check (account_kind in ('VIRTUAL_BANK_ACCOUNT','STABLECOIN_COLLECTION','CUSTODY_WALLET')),
  currency_code text not null,
  jurisdiction_code char(2) not null,
  idempotency_key text not null unique,
  request_status text not null default 'AWAITING_PROVIDER_CONFIGURATION'
    check (request_status in ('AWAITING_PROVIDER_CONFIGURATION','QUEUED','SUBMITTED','PROVISIONING','ACTIVE','FAILED','CANCELLED')),
  provider_request_reference text,
  provider_customer_reference text,
  provider_address_reference text,
  failure_code text,
  failure_message text,
  request_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(request_metadata) = 'object'),
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists broker_financial_provisioning_owner_idx
  on public.broker_financial_account_provisioning_requests (broker_id, request_status, requested_at desc);

create table if not exists public.broker_collection_destinations (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete restrict,
  destination_type text not null check (destination_type in ('BANK_ACCOUNT','VIRTUAL_ACCOUNT','CRYPTO_WALLET','QUIDAX_WALLET')),
  country_code char(2) not null,
  currency_code text not null,
  asset_id uuid references public.financial_assets(id) on delete restrict,
  network_id uuid references public.financial_networks(id) on delete restrict,
  provider_id uuid references public.financial_providers(id) on delete restrict,
  provider_beneficiary_reference text,
  details_ciphertext bytea,
  encryption_key_version text not null default 'v1',
  display_name text,
  masked_identifier text,
  verification_status text not null default 'PENDING'
    check (verification_status in ('PENDING','SUBMITTED','VERIFIED','REJECTED','SUSPENDED')),
  is_active boolean not null default true,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((destination_type not in ('CRYPTO_WALLET','QUIDAX_WALLET')) or (asset_id is not null and network_id is not null))
);
create index if not exists broker_collection_destinations_owner_idx
  on public.broker_collection_destinations (broker_id, is_active, destination_type);

create table if not exists public.broker_payment_rail_rules (
  id uuid primary key default gen_random_uuid(),
  country_code char(2) not null,
  asset_id uuid not null references public.financial_assets(id) on delete restrict,
  network_id uuid references public.financial_networks(id) on delete restrict,
  provider_id uuid references public.financial_providers(id) on delete restrict,
  operation text not null check (operation in ('COLLECTION','PAYOUT','CONVERSION')),
  rule_status text not null default 'PENDING_REVIEW'
    check (rule_status in ('PENDING_REVIEW','APPROVED','RESTRICTED','REJECTED','SUSPENDED')),
  enabled boolean not null default false,
  effective_from timestamptz not null default now(),
  effective_until timestamptz,
  legal_basis_reference text,
  policy_notes text,
  created_at timestamptz not null default now(),
  check (effective_until is null or effective_until > effective_from),
  check (rule_status = 'APPROVED' or enabled = false)
);
create unique index if not exists broker_payment_rail_rules_unique
  on public.broker_payment_rail_rules (country_code, asset_id, (coalesce(network_id, '00000000-0000-0000-0000-000000000000'::uuid)), (coalesce(provider_id, '00000000-0000-0000-0000-000000000000'::uuid)), operation);

create table if not exists public.broker_pricing_snapshots (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete restrict,
  mission_id text references public.missions(id) on delete restrict,
  deal_id uuid references public.broker_deals(id) on delete restrict,
  created_by_auth_user_id uuid references auth.users(id) on delete set null,
  base_cost numeric(24,8) not null check (base_cost >= 0),
  markup_mode text not null check (markup_mode in ('PERCENTAGE','FIXED')),
  markup_percentage numeric(9,4) not null default 0 check (markup_percentage >= 0 and markup_percentage <= 1000),
  markup_amount numeric(24,8) not null check (markup_amount >= 0),
  platform_fee numeric(24,8) not null default 0 check (platform_fee >= 0),
  client_total numeric(24,8) not null check (client_total >= 0),
  currency_code text not null,
  fx_quote_reference text,
  pricing_version integer not null default 1,
  pricing_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(pricing_snapshot) = 'object'),
  created_at timestamptz not null default now(),
  check (abs(client_total - (base_cost + markup_amount + platform_fee)) < 0.00000001)
);
create index if not exists broker_pricing_snapshots_mission_idx
  on public.broker_pricing_snapshots (broker_id, mission_id, created_at desc);


create table if not exists public.broker_mission_payment_claims (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete restrict,
  mission_id text not null references public.missions(id) on delete restrict,
  pricing_snapshot_id uuid not null references public.broker_pricing_snapshots(id) on delete restrict,
  rail_type text not null check (rail_type in ('BANK_TRANSFER','STABLECOIN')),
  claim_status text not null default 'CLAIMED'
    check (claim_status in ('CLAIMED','PROVISIONING','ACTIVE','PAYMENT_PENDING','PAID','EXPIRED','CANCELLED','REVIEW_REQUIRED','FAILED')),
  idempotency_key text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists broker_mission_payment_claims_one_live_rail_uq
  on public.broker_mission_payment_claims (broker_id, mission_id)
  where claim_status in ('CLAIMED','PROVISIONING','ACTIVE','PAYMENT_PENDING','PAID','REVIEW_REQUIRED');
create index if not exists broker_mission_payment_claims_status_idx
  on public.broker_mission_payment_claims (broker_id, claim_status, expires_at);

create table if not exists public.broker_mission_bank_payment_instructions (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete restrict,
  mission_id text not null references public.missions(id) on delete restrict,
  pricing_snapshot_id uuid not null references public.broker_pricing_snapshots(id) on delete restrict,
  collection_destination_id uuid not null references public.broker_collection_destinations(id) on delete restrict,
  payment_claim_id uuid not null references public.broker_mission_payment_claims(id) on delete restrict,
  payment_reference text not null unique,
  idempotency_key text not null unique,
  expected_amount numeric(24,8) not null check (expected_amount > 0),
  currency_code text not null,
  instruction_status text not null default 'ACTIVE'
    check (instruction_status in ('ACTIVE','PAYMENT_DECLARED','PAYMENT_PENDING_VERIFICATION','PAID','EXPIRED','CANCELLED','REVIEW_REQUIRED')),
  destination_snapshot_ciphertext bytea not null,
  encryption_key_version text not null default 'v1',
  destination_display_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(destination_display_snapshot) = 'object'),
  verification_reference text,
  verified_by_auth_user_id uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists broker_mission_bank_instructions_owner_idx
  on public.broker_mission_bank_payment_instructions (broker_id, mission_id, created_at desc);

create table if not exists public.broker_mission_payment_instructions (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete restrict,
  mission_id text not null references public.missions(id) on delete restrict,
  pricing_snapshot_id uuid not null references public.broker_pricing_snapshots(id) on delete restrict,
  provider_id uuid not null references public.financial_providers(id) on delete restrict,
  financial_account_id uuid references public.broker_financial_accounts(id) on delete restrict,
  payment_claim_id uuid not null references public.broker_mission_payment_claims(id) on delete restrict,
  provisioning_request_id uuid references public.broker_financial_account_provisioning_requests(id) on delete restrict,
  asset_id uuid not null references public.financial_assets(id) on delete restrict,
  network_id uuid not null references public.financial_networks(id) on delete restrict,
  country_code char(2) not null,
  provider_customer_reference text not null,
  provider_address_reference text not null,
  payment_address text,
  destination_tag text,
  expected_amount numeric(24,8) not null check (expected_amount > 0),
  expected_currency_code text not null,
  instruction_status text not null default 'ACTIVE'
    check (instruction_status in ('PROVISIONING','ACTIVE','PAYMENT_PENDING','PAID','EXPIRED','CANCELLED','REVIEW_REQUIRED')),
  idempotency_key text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, provider_address_reference)
);
create index if not exists broker_mission_payment_instructions_owner_idx
  on public.broker_mission_payment_instructions (broker_id, mission_id, created_at desc);
create index if not exists broker_mission_payment_instructions_address_idx
  on public.broker_mission_payment_instructions (provider_address_reference);

create table if not exists public.broker_financial_events (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete restrict,
  mission_id text references public.missions(id) on delete restrict,
  provider_id uuid references public.financial_providers(id) on delete restrict,
  provider_account_id uuid references public.broker_financial_accounts(id) on delete restrict,
  asset_id uuid not null references public.financial_assets(id) on delete restrict,
  network_id uuid references public.financial_networks(id) on delete restrict,
  event_type text not null check (event_type in (
    'COLLECTION_CREATED','COLLECTION_PENDING','COLLECTION_CONFIRMED','COLLECTION_REJECTED',
    'COLLECTION_REVERSED','COLLECTION_FAILED','BROKER_MARKUP_EARNED','BROKER_COMMISSION_EARNED','BROKER_COMMISSION_SETTLED',
    'WITHDRAWAL_REQUESTED','WITHDRAWAL_RESERVED','WITHDRAWAL_SUBMITTED',
    'WITHDRAWAL_SETTLED','WITHDRAWAL_FAILED','WITHDRAWAL_RELEASED','RECONCILIATION_EXCEPTION'
  )),
  event_status text not null default 'PENDING'
    check (event_status in ('PENDING','CONFIRMED','POSTED','FAILED','REVERSED','REVIEW_REQUIRED')),
  amount numeric(24,8) not null check (amount >= 0),
  fee_amount numeric(24,8) not null default 0 check (fee_amount >= 0),
  currency_code text not null,
  provider_transaction_reference text,
  provider_event_reference text,
  blockchain_transaction_hash text,
  idempotency_key text not null unique,
  payload_hash text,
  occurred_at timestamptz,
  verified_at timestamptz,
  posted_journal_id uuid references public.financial_journals(id) on delete restrict,
  event_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(event_metadata) = 'object'),
  created_at timestamptz not null default now(),
  unique (provider_id, provider_transaction_reference)
);
create index if not exists broker_financial_events_owner_idx
  on public.broker_financial_events (broker_id, created_at desc);
create index if not exists broker_financial_events_mission_idx
  on public.broker_financial_events (mission_id, created_at desc);

create table if not exists public.broker_payout_destinations (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete restrict,
  destination_type text not null check (destination_type in ('BANK_ACCOUNT','CRYPTO_WALLET')),
  country_code char(2) not null,
  currency_code text not null,
  asset_id uuid references public.financial_assets(id) on delete restrict,
  network_id uuid references public.financial_networks(id) on delete restrict,
  provider_id uuid references public.financial_providers(id) on delete restrict,
  provider_beneficiary_reference text,
  details_ciphertext bytea not null,
  encryption_key_version text not null default 'v1',
  display_name text,
  bank_name text,
  masked_identifier text not null,
  verification_status text not null default 'PENDING'
    check (verification_status in ('PENDING','SUBMITTED','VERIFIED','REJECTED','SUSPENDED')),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((destination_type <> 'CRYPTO_WALLET') or (asset_id is not null and network_id is not null))
);
create index if not exists broker_payout_destinations_owner_idx
  on public.broker_payout_destinations (broker_id, verification_status, destination_type);

create table if not exists public.broker_withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete restrict,
  destination_id uuid not null references public.broker_payout_destinations(id) on delete restrict,
  provider_id uuid references public.financial_providers(id) on delete restrict,
  asset_id uuid not null references public.financial_assets(id) on delete restrict,
  network_id uuid references public.financial_networks(id) on delete restrict,
  amount numeric(24,8) not null check (amount > 0),
  fee_amount numeric(24,8) not null default 0 check (fee_amount >= 0),
  destination_amount numeric(24,8) not null check (destination_amount > 0),
  currency_code text not null,
  destination_currency_code text not null,
  fx_quote_reference text,
  fx_rate numeric(24,12),
  withdrawal_status text not null default 'REQUESTED'
    check (withdrawal_status in ('REQUESTED','PENDING_REVIEW','RESERVED','SUBMITTED','PROCESSING','SETTLED','FAILED','REJECTED','CANCELLED','RELEASED')),
  idempotency_key text not null unique,
  provider_transfer_reference text,
  reservation_journal_id uuid references public.financial_journals(id) on delete restrict,
  settlement_journal_id uuid references public.financial_journals(id) on delete restrict,
  requested_by_auth_user_id uuid references auth.users(id) on delete set null,
  approved_by_auth_user_id uuid references auth.users(id) on delete set null,
  settled_at timestamptz,
  failure_code text,
  failure_message text,
  withdrawal_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(withdrawal_metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists broker_withdrawal_owner_idx
  on public.broker_withdrawal_requests (broker_id, withdrawal_status, created_at desc);

alter table public.broker_commission_ledger
  add column if not exists accrual_journal_id uuid references public.financial_journals(id) on delete restrict,
  add column if not exists settlement_journal_id uuid references public.financial_journals(id) on delete restrict,
  add column if not exists settlement_reference text,
  add column if not exists settlement_evidence_verified boolean not null default false;

create or replace function public.post_broker_commission_accrual()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog','public','auth'
as $broker_commission_accrual$
declare
  v_asset_id uuid;
  v_expense_id uuid;
  v_pending_id uuid;
  v_journal_id uuid;
begin
  if new.settlement_status <> 'PENDING' or coalesce(new.earned_commission_amount,0) <= 0 then
    return new;
  end if;
  select id into v_asset_id from public.financial_assets
    where asset_code=new.currency and asset_status='ACTIVE';
  if v_asset_id is null then raise exception 'BROKER_COMMISSION_ASSET_NOT_ACTIVE'; end if;

  insert into public.financial_ledger_accounts
    (account_code,account_name,account_class,normal_balance,asset_id,owner_scope)
  values ('BROKER_COMMISSION_EXPENSE','Broker commission expense','EXPENSE','DEBIT',v_asset_id,'PLATFORM')
  on conflict (asset_id,account_code) where owner_scope='PLATFORM' do nothing;
  select id into v_expense_id from public.financial_ledger_accounts
    where owner_scope='PLATFORM' and asset_id=v_asset_id and account_code='BROKER_COMMISSION_EXPENSE';

  insert into public.financial_ledger_accounts
    (account_code,account_name,account_class,normal_balance,asset_id,owner_scope,broker_id)
  values ('BROKER_COMMISSION_PENDING','Broker commission pending settlement','LIABILITY','CREDIT',v_asset_id,'BROKER',new.broker_id)
  on conflict (broker_id,asset_id,account_code) where owner_scope='BROKER' do nothing;
  select id into v_pending_id from public.financial_ledger_accounts
    where owner_scope='BROKER' and broker_id=new.broker_id and asset_id=v_asset_id and account_code='BROKER_COMMISSION_PENDING';

  insert into public.financial_journals
    (journal_reference,asset_id,source_type,source_reference,correlation_id,idempotency_key,journal_status,description,metadata)
  values
    ('BRK-COMM-'||upper(substr(replace(new.id::text,'-',''),1,20)),v_asset_id,'BROKER_COMMISSION_EARNED',
     new.id::text,new.id,'broker-commission-accrual:'||new.id::text,'DRAFT',
     'Broker commission accrued pending settlement',
     jsonb_build_object('broker_id',new.broker_id,'mission_id',new.mission_id,'commission_ledger_id',new.id))
  on conflict (idempotency_key) do nothing returning id into v_journal_id;

  if v_journal_id is not null then
    insert into public.financial_ledger_entries(journal_id,asset_id,ledger_account_id,debit_amount,entry_description)
    values(v_journal_id,v_asset_id,v_expense_id,new.earned_commission_amount,'Broker commission expense accrual');
    insert into public.financial_ledger_entries(journal_id,asset_id,ledger_account_id,credit_amount,entry_description)
    values(v_journal_id,v_asset_id,v_pending_id,new.earned_commission_amount,'Broker pending commission liability');
    update public.financial_journals set journal_status='POSTED',posted_at=now() where id=v_journal_id;
  else
    select id into v_journal_id from public.financial_journals
      where idempotency_key='broker-commission-accrual:'||new.id::text;
  end if;

  update public.broker_commission_ledger set accrual_journal_id=v_journal_id where id=new.id;
  return new;
end;
$broker_commission_accrual$;

drop trigger if exists broker_commission_accrual_to_shared_ledger on public.broker_commission_ledger;
create trigger broker_commission_accrual_to_shared_ledger
after insert on public.broker_commission_ledger
for each row execute function public.post_broker_commission_accrual();

create or replace function public.guard_broker_commission_settlement()
returns trigger
language plpgsql
set search_path to 'pg_catalog','public'
as $broker_commission_guard$
begin
  if new.settlement_status='SETTLED' and old.settlement_status is distinct from 'SETTLED'
     and (new.settlement_evidence_verified is distinct from true
       or nullif(trim(new.settlement_reference),'') is null
       or new.settlement_journal_id is null) then
    raise exception 'BROKER_COMMISSION_SETTLEMENT_EVIDENCE_REQUIRED';
  end if;
  return new;
end;
$broker_commission_guard$;

drop trigger if exists broker_commission_settlement_evidence_guard on public.broker_commission_ledger;
create trigger broker_commission_settlement_evidence_guard
before update of settlement_status on public.broker_commission_ledger
for each row execute function public.guard_broker_commission_settlement();

create or replace function public.broker_settle_commission(
  p_commission_id uuid,
  p_verification_reference text
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog','public','auth'
as $broker_commission_settle$
declare
  v_commission public.broker_commission_ledger%rowtype;
  v_asset_id uuid;
  v_pending_id uuid;
  v_available_id uuid;
  v_journal_id uuid;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED';
  end if;
  if nullif(trim(p_verification_reference),'') is null then
    raise exception 'SETTLEMENT_VERIFICATION_REFERENCE_REQUIRED';
  end if;

  select * into v_commission from public.broker_commission_ledger
    where id=p_commission_id for update;
  if not found then raise exception 'BROKER_COMMISSION_NOT_FOUND'; end if;
  if v_commission.settlement_status='SETTLED' and v_commission.settlement_journal_id is not null then
    return jsonb_build_object('commission_id',v_commission.id,'status','SETTLED','journal_id',v_commission.settlement_journal_id);
  end if;
  if v_commission.settlement_status <> 'PENDING' or v_commission.accrual_journal_id is null then
    raise exception 'BROKER_COMMISSION_NOT_ELIGIBLE_FOR_SETTLEMENT';
  end if;

  select id into v_asset_id from public.financial_assets
    where asset_code=v_commission.currency and asset_status='ACTIVE';
  if v_asset_id is null then raise exception 'BROKER_COMMISSION_ASSET_NOT_ACTIVE'; end if;

  insert into public.financial_ledger_accounts
    (account_code,account_name,account_class,normal_balance,asset_id,owner_scope,broker_id)
  values ('BROKER_COMMISSION_PENDING','Broker commission pending settlement','LIABILITY','CREDIT',v_asset_id,'BROKER',v_commission.broker_id)
  on conflict (broker_id,asset_id,account_code) where owner_scope='BROKER' do nothing;
  select id into v_pending_id from public.financial_ledger_accounts
    where owner_scope='BROKER' and broker_id=v_commission.broker_id and asset_id=v_asset_id and account_code='BROKER_COMMISSION_PENDING';

  insert into public.financial_ledger_accounts
    (account_code,account_name,account_class,normal_balance,asset_id,owner_scope,broker_id)
  values ('BROKER_AVAILABLE','Broker available earnings','LIABILITY','CREDIT',v_asset_id,'BROKER',v_commission.broker_id)
  on conflict (broker_id,asset_id,account_code) where owner_scope='BROKER' do nothing;
  select id into v_available_id from public.financial_ledger_accounts
    where owner_scope='BROKER' and broker_id=v_commission.broker_id and asset_id=v_asset_id and account_code='BROKER_AVAILABLE';

  insert into public.financial_journals
    (journal_reference,asset_id,source_type,source_reference,correlation_id,idempotency_key,journal_status,description,metadata)
  values
    ('BRK-SET-'||upper(substr(replace(v_commission.id::text,'-',''),1,20)),v_asset_id,'BROKER_COMMISSION_SETTLEMENT',
     v_commission.id::text,v_commission.id,'broker-commission-settlement:'||v_commission.id::text,'DRAFT',
     'Broker commission moved from pending to available after verified settlement',
     jsonb_build_object('broker_id',v_commission.broker_id,'mission_id',v_commission.mission_id,'verification_reference',p_verification_reference))
  on conflict (idempotency_key) do nothing returning id into v_journal_id;

  if v_journal_id is not null then
    insert into public.financial_ledger_entries(journal_id,asset_id,ledger_account_id,debit_amount,entry_description)
    values(v_journal_id,v_asset_id,v_pending_id,v_commission.earned_commission_amount,'Release pending broker commission');
    insert into public.financial_ledger_entries(journal_id,asset_id,ledger_account_id,credit_amount,entry_description)
    values(v_journal_id,v_asset_id,v_available_id,v_commission.earned_commission_amount,'Credit available broker earnings');
    update public.financial_journals set journal_status='POSTED',posted_at=now() where id=v_journal_id;
  else
    select id into v_journal_id from public.financial_journals
      where idempotency_key='broker-commission-settlement:'||v_commission.id::text;
  end if;

  update public.broker_commission_ledger set
    settlement_status='SETTLED',settled_at=now(),updated_at=now(),
    settlement_reference=trim(p_verification_reference),settlement_evidence_verified=true,
    settlement_journal_id=v_journal_id
  where id=v_commission.id;

  insert into public.broker_financial_events
    (broker_id,mission_id,asset_id,event_type,event_status,amount,currency_code,
     idempotency_key,posted_journal_id,verified_at,event_metadata)
  values
    (v_commission.broker_id,v_commission.mission_id,v_asset_id,'BROKER_COMMISSION_SETTLED','POSTED',
     v_commission.earned_commission_amount,v_commission.currency,
     'broker-commission-settled:'||v_commission.id::text,v_journal_id,now(),
     jsonb_build_object('commission_ledger_id',v_commission.id,'verification_reference',p_verification_reference))
  on conflict (idempotency_key) do nothing;

  return jsonb_build_object('commission_id',v_commission.id,'status','SETTLED','journal_id',v_journal_id);
end;
$broker_commission_settle$;

revoke all on function public.broker_settle_commission(uuid,text) from public, anon, authenticated;
grant execute on function public.broker_settle_commission(uuid,text) to service_role;

create or replace function public.broker_claim_mission_payment_rail(
  p_broker_id uuid,
  p_mission_id text,
  p_pricing_snapshot_id uuid,
  p_rail_type text,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog','public','auth'
as $broker_payment_claim$
declare
  v_claim_id uuid;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED';
  end if;
  if p_rail_type not in ('BANK_TRANSFER','STABLECOIN') or p_expires_at <= now() then
    raise exception 'INVALID_MISSION_PAYMENT_CLAIM';
  end if;
  if not exists (
    select 1 from public.broker_pricing_snapshots s
    where s.id=p_pricing_snapshot_id and s.broker_id=p_broker_id and s.mission_id=p_mission_id
  ) then
    raise exception 'MISSION_PRICING_SNAPSHOT_NOT_OWNED';
  end if;

  insert into public.broker_mission_payment_claims
    (broker_id,mission_id,pricing_snapshot_id,rail_type,claim_status,idempotency_key,expires_at)
  values
    (p_broker_id,p_mission_id,p_pricing_snapshot_id,p_rail_type,'CLAIMED',
     'broker-payment-claim:'||gen_random_uuid()::text,p_expires_at)
  on conflict do nothing
  returning id into v_claim_id;

  if v_claim_id is null then
    raise exception 'MISSION_PAYMENT_RAIL_ALREADY_CLAIMED';
  end if;
  return v_claim_id;
end;
$broker_payment_claim$;

revoke all on function public.broker_claim_mission_payment_rail(uuid,text,uuid,text,timestamptz) from public, anon, authenticated;
grant execute on function public.broker_claim_mission_payment_rail(uuid,text,uuid,text,timestamptz) to service_role;

create or replace function public.broker_confirm_bank_mission_payment(
  p_instruction_id uuid,
  p_verification_reference text,
  p_verified_by_auth_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog','public','auth'
as $broker_bank_payment_confirm$
declare
  v_instruction public.broker_mission_bank_payment_instructions%rowtype;
  v_quote public.broker_pricing_snapshots%rowtype;
  v_asset_id uuid;
  v_within_expiry boolean;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED';
  end if;
  if nullif(trim(p_verification_reference),'') is null or p_verified_by_auth_user_id is null then
    raise exception 'BANK_PAYMENT_VERIFICATION_EVIDENCE_REQUIRED';
  end if;

  select * into v_instruction from public.broker_mission_bank_payment_instructions
    where id=p_instruction_id for update;
  if not found then raise exception 'BROKER_BANK_PAYMENT_INSTRUCTION_NOT_FOUND'; end if;
  if v_instruction.instruction_status='PAID' then
    return jsonb_build_object('instruction_id',v_instruction.id,'status','PAID');
  end if;
  if v_instruction.instruction_status not in ('ACTIVE','PAYMENT_DECLARED','PAYMENT_PENDING_VERIFICATION','EXPIRED','REVIEW_REQUIRED') then
    raise exception 'BROKER_BANK_PAYMENT_NOT_ELIGIBLE_FOR_VERIFICATION';
  end if;

  select * into v_quote from public.broker_pricing_snapshots where id=v_instruction.pricing_snapshot_id;
  if not found or v_quote.broker_id<>v_instruction.broker_id or v_quote.mission_id<>v_instruction.mission_id
     or v_quote.currency_code<>v_instruction.currency_code or v_quote.client_total<>v_instruction.expected_amount then
    raise exception 'BROKER_BANK_PAYMENT_QUOTE_MISMATCH';
  end if;
  select id into v_asset_id from public.financial_assets
    where asset_code=v_instruction.currency_code and asset_status='ACTIVE';
  if v_asset_id is null then raise exception 'BROKER_BANK_PAYMENT_ASSET_NOT_ACTIVE'; end if;

  v_within_expiry := v_instruction.instruction_status <> 'EXPIRED' and v_instruction.expires_at > now();
  update public.broker_mission_bank_payment_instructions set
    instruction_status=case when v_within_expiry then 'PAID' else 'REVIEW_REQUIRED' end,
    verification_reference=trim(p_verification_reference),
    verified_by_auth_user_id=p_verified_by_auth_user_id,verified_at=now(),updated_at=now()
  where id=p_instruction_id;
  update public.broker_mission_payment_claims set
    claim_status=case when v_within_expiry then 'PAID' else 'EXPIRED' end,updated_at=now()
    where id=v_instruction.payment_claim_id;

  insert into public.broker_financial_events
    (broker_id,mission_id,asset_id,event_type,event_status,amount,currency_code,
     idempotency_key,verified_at,event_metadata)
  values
    (v_instruction.broker_id,v_instruction.mission_id,v_asset_id,'COLLECTION_CONFIRMED',
     case when v_within_expiry then 'CONFIRMED' else 'REVIEW_REQUIRED' end,
     v_instruction.expected_amount,v_instruction.currency_code,
     'broker-bank-collection-confirmed:'||v_instruction.id::text,now(),
     jsonb_build_object('bank_payment_instruction_id',v_instruction.id,'payment_reference',v_instruction.payment_reference,
       'verification_reference',trim(p_verification_reference),'verified_by_auth_user_id',p_verified_by_auth_user_id,
       'within_instruction_expiry',v_within_expiry))
  on conflict (idempotency_key) do nothing;

  if v_quote.markup_amount > 0 and v_within_expiry then
    insert into public.broker_financial_events
      (broker_id,mission_id,asset_id,event_type,event_status,amount,currency_code,
       idempotency_key,verified_at,event_metadata)
    values
      (v_instruction.broker_id,v_instruction.mission_id,v_asset_id,'BROKER_MARKUP_EARNED','CONFIRMED',
       v_quote.markup_amount,v_quote.currency_code,
       'broker-bank-markup-earned:'||v_instruction.id::text,now(),
       jsonb_build_object('pricing_snapshot_id',v_quote.id,'bank_payment_instruction_id',v_instruction.id,
         'payment_reference',v_instruction.payment_reference,'markup_is_not_withdrawable_until_ledger_settlement',true))
    on conflict (idempotency_key) do nothing;
  end if;

  return jsonb_build_object('instruction_id',v_instruction.id,'status',case when v_within_expiry then 'PAID' else 'REVIEW_REQUIRED' end,'verification_reference',trim(p_verification_reference));
end;
$broker_bank_payment_confirm$;

revoke all on function public.broker_confirm_bank_mission_payment(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.broker_confirm_bank_mission_payment(uuid,text,uuid) to service_role;

create or replace view public.broker_wallet_balances as
select
  a.broker_id,
  a.asset_id,
  f.asset_code as currency_code,
  a.account_code,
  a.account_name,
  coalesce(sum(e.credit_amount - e.debit_amount) filter (where j.id is not null),0)::numeric(24,8) as balance
from public.financial_ledger_accounts a
join public.financial_assets f on f.id=a.asset_id
left join public.financial_ledger_entries e on e.ledger_account_id=a.id and e.asset_id=a.asset_id
left join public.financial_journals j on j.id=e.journal_id and j.journal_status='POSTED'
where a.owner_scope='BROKER'
  and a.account_code in ('BROKER_COMMISSION_PENDING','BROKER_AVAILABLE','BROKER_RESERVED')
group by a.broker_id,a.asset_id,f.asset_code,a.account_code,a.account_name;
revoke all on public.broker_wallet_balances from anon, authenticated;
grant select on public.broker_wallet_balances to service_role;
revoke all on function public.post_broker_commission_accrual() from public, anon, authenticated;
revoke all on function public.guard_broker_commission_settlement() from public, anon, authenticated;

-- No client-facing direct table access: all writes and sensitive reads go through
-- authenticated Worker endpoints and service-role-only database operations.
alter table public.broker_financial_profiles enable row level security;
alter table public.broker_financial_accounts enable row level security;
alter table public.broker_financial_account_provisioning_requests enable row level security;
alter table public.broker_collection_destinations enable row level security;
alter table public.broker_payout_destinations enable row level security;
alter table public.broker_mission_payment_claims enable row level security;
alter table public.broker_mission_bank_payment_instructions enable row level security;
alter table public.broker_payment_rail_rules enable row level security;
alter table public.broker_pricing_snapshots enable row level security;
alter table public.broker_financial_events enable row level security;
alter table public.broker_mission_payment_instructions enable row level security;
alter table public.broker_withdrawal_requests enable row level security;

revoke all on public.broker_financial_profiles, public.broker_financial_accounts,
  public.broker_financial_account_provisioning_requests, public.broker_collection_destinations, public.broker_payout_destinations, public.broker_mission_payment_claims, public.broker_mission_bank_payment_instructions,
  public.broker_payment_rail_rules, public.broker_pricing_snapshots,
  public.broker_financial_events, public.broker_mission_payment_instructions, public.broker_withdrawal_requests
from anon, authenticated;
grant all on public.broker_financial_profiles, public.broker_financial_accounts,
  public.broker_financial_account_provisioning_requests, public.broker_collection_destinations, public.broker_payout_destinations, public.broker_mission_bank_payment_instructions,
  public.broker_payment_rail_rules, public.broker_pricing_snapshots,
  public.broker_financial_events, public.broker_mission_payment_instructions, public.broker_withdrawal_requests
to service_role;

-- Register Quidax as the primary digital-asset provider, but keep it non-operational
-- until 15D configures credentials, provider onboarding, asset/network and jurisdiction approvals.
insert into public.financial_providers
  (provider_code, display_name, provider_category, operating_status, supported_jurisdictions, integration_metadata)
values
  ('QUIDAX', 'Quidax', 'DIGITAL_ASSET_CUSTODY', 'PENDING_REVIEW', array[]::text[],
   jsonb_build_object('integration', 'BROKER_STABLECOIN', 'execution_mode', 'API', 'primary_for_brokers', true, 'credentials_configured', false))
on conflict (provider_code) do nothing;

insert into public.financial_provider_capabilities
  (provider_id, capability_code, jurisdiction_code, capability_status, limits, capability_metadata)
select p.id, c.capability_code, 'GLOBAL', 'PENDING_REVIEW', '{}'::jsonb,
       jsonb_build_object('scope', 'BROKER', 'requires_provider_credentials', true, 'requires_country_asset_network_approval', true)
from public.financial_providers p
cross join (values
  ('CREATE_CUSTOMER'),
  ('PROVISION_CUSTODY_ACCOUNT'),
  ('PROVISION_DEPOSIT_ADDRESS'),
  ('READ_CUSTODY_BALANCE'),
  ('PROCESS_STABLECOIN_DEPOSIT'),
  ('SUBMIT_STABLECOIN_WITHDRAWAL'),
  ('WEBHOOK_EVENTS'),
  ('RECONCILIATION')
) as c(capability_code)
where p.provider_code = 'QUIDAX'
  and not exists (
    select 1 from public.financial_provider_capabilities existing
    where existing.provider_id = p.id
      and existing.capability_code = c.capability_code
      and existing.asset_id is null
      and existing.network_id is null
      and existing.jurisdiction_code = 'GLOBAL'
  );

create or replace function public.reject_broker_financial_event_mutation()
returns trigger
language plpgsql
set search_path = public
as $broker_financial_event$
begin
  raise exception 'BROKER_FINANCIAL_EVENTS_ARE_APPEND_ONLY';
end;
$broker_financial_event$;

drop trigger if exists broker_financial_events_append_only on public.broker_financial_events;
create trigger broker_financial_events_append_only
before update or delete on public.broker_financial_events
for each row execute function public.reject_broker_financial_event_mutation();

drop trigger if exists broker_pricing_snapshots_append_only on public.broker_pricing_snapshots;
create trigger broker_pricing_snapshots_append_only
before update or delete on public.broker_pricing_snapshots
for each row execute function public.reject_broker_financial_event_mutation();

commit;
