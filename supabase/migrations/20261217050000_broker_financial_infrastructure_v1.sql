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
    'BROKER_MISSION_COLLECTION','BROKER_MARKUP_EARNED','BROKER_COMMISSION_EARNED',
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
  check ((account_kind not in ('STABLECOIN_COLLECTION','CUSTODY_WALLET')) or wallet_address is not null)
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


create table if not exists public.broker_mission_bank_payment_instructions (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.brokers(id) on delete restrict,
  mission_id text not null references public.missions(id) on delete restrict,
  pricing_snapshot_id uuid not null references public.broker_pricing_snapshots(id) on delete restrict,
  collection_destination_id uuid not null references public.broker_collection_destinations(id) on delete restrict,
  payment_reference text not null unique,
  expected_amount numeric(24,8) not null check (expected_amount > 0),
  currency_code text not null,
  instruction_status text not null default 'ACTIVE'
    check (instruction_status in ('ACTIVE','PAYMENT_DECLARED','PAYMENT_PENDING_VERIFICATION','PAID','EXPIRED','CANCELLED','REVIEW_REQUIRED')),
  destination_snapshot_ciphertext bytea not null,
  destination_display_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(destination_display_snapshot) = 'object'),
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
  asset_id uuid not null references public.financial_assets(id) on delete restrict,
  network_id uuid not null references public.financial_networks(id) on delete restrict,
  country_code char(2) not null,
  provider_customer_reference text not null,
  provider_address_reference text not null,
  payment_address text not null,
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
    'COLLECTION_REVERSED','BROKER_MARKUP_EARNED','BROKER_COMMISSION_EARNED',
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

-- No client-facing direct table access: all writes and sensitive reads go through
-- authenticated Worker endpoints and service-role-only database operations.
alter table public.broker_financial_profiles enable row level security;
alter table public.broker_financial_accounts enable row level security;
alter table public.broker_financial_account_provisioning_requests enable row level security;
alter table public.broker_collection_destinations enable row level security;
alter table public.broker_payout_destinations enable row level security;
alter table public.broker_mission_bank_payment_instructions enable row level security;
alter table public.broker_payment_rail_rules enable row level security;
alter table public.broker_pricing_snapshots enable row level security;
alter table public.broker_financial_events enable row level security;
alter table public.broker_mission_payment_instructions enable row level security;
alter table public.broker_withdrawal_requests enable row level security;

revoke all on public.broker_financial_profiles, public.broker_financial_accounts,
  public.broker_financial_account_provisioning_requests, public.broker_collection_destinations, public.broker_payout_destinations, public.broker_mission_bank_payment_instructions,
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
