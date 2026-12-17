# Broker financial infrastructure v1 — deployment and enablement

This extension is intentionally fail-closed. It adds broker-owned financial identity, encrypted collection and payout destinations, a double-entry broker commission wallet, mission-specific bank instructions, and mission-specific Quidax stablecoin instructions. It does not activate any new payment rail or execute withdrawals by itself.

## What the migration adds

- Extends shared `financial_ledger_accounts.owner_scope` with `BROKER` and a broker owner FK.
- Adds broker financial profiles, provider-linked accounts, provisioning requests, collection destinations, payout beneficiaries, country/asset/network rail rules, and immutable pricing snapshots.
- Adds mission-specific bank payment instructions and mission-specific stablecoin payment addresses.
- Adds append-only broker financial events and withdrawal request records.
- Registers Quidax as the primary digital-asset provider with `PENDING_REVIEW` status and all broker capabilities `PENDING_REVIEW`.
- Adds a double-entry commission accrual journal, a service-role-only commission settlement RPC, and a broker wallet balance view.
- Keeps mission funds, broker markup, broker commission, and broker withdrawals as separate records.

## Required Cloudflare Worker secrets

Configure these on the `broker-15d-wings` Worker. Never put them in Vite variables, source code, client bundles, or GitHub files.

```bash
npx wrangler secret put QUIDAX_API_SECRET
npx wrangler secret put QUIDAX_WEBHOOK_SECRET
openssl rand -base64 32
npx wrangler secret put BROKER_FINANCE_ENCRYPTION_KEY
```

The encryption key must be a base64-encoded 32-byte key. Store the generated value in your approved secret manager before submitting it to Wrangler. Bank account numbers are encrypted with AES-256-GCM before insertion; the database stores only ciphertext plus a version marker and masked display fields.

Also retain the existing Supabase secrets:

```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
```

## Quidax setup

The webhook callback URL is:

`https://broker.15dwings.com.ng/api/broker/finance/quidax/webhook`

Configure that HTTPS URL and the matching webhook signing secret in the Quidax merchant dashboard. The handler validates the `quidax-signature` HMAC, enforces a short timestamp window, maps the payment address to one mission instruction, re-queries the deposit, checks the exact quoted amount, and uses an idempotency key to prevent duplicate financial events.

The integration uses Quidax's sub-account and payment-address APIs. A Quidax sub-account is created once per broker and a fresh deposit address is generated for each mission quote. Quidax may return the address asynchronously; until the `wallet.address.generated` webhook arrives and is mapped to the mission, the instruction stays `PROVISIONING` and the broker UI explicitly says not to send funds. The Worker also checks the selected network against the sub-account wallet's live `networks` list before requesting an address. A database-level atomic payment-rail claim prevents concurrent bank and stablecoin instructions for the same mission; only one rail can be active at a time. Instructions expire after 24 hours, and late or mismatched provider events are routed to review without silently settling an expired quote. A deposit must match the quoted amount exactly; partial, excess, late or ambiguous deposits are not automatically settled. The code does not assume that the Quidax sub-account custody model is equivalent to a broker-owned bank account; the custody model remains `UNKNOWN` pending the commercial and legal custody arrangement.

Official Quidax references used for the integration:
- Sub-account creation: https://docs.quidax.io/reference/create-sub-accounts
- Payment address creation: https://docs.quidax.io/reference/create-payment-address-for-a-cryptocurrency
- Address generation guide and asynchronous `wallet.address.generated` event: https://docs.quidax.io/docs/how-to-generate-a-wallet-address
- Deposit lookup for re-query: https://docs.quidax.io/reference/deposits-1
- Deposit confirmation webhook payload: https://docs.quidax.io/docs/deposit-transaction-confirmation
- Successful deposit webhook payload: https://docs.quidax.io/docs/deposit-successful
- Webhook signature and delivery guidance: https://docs.quidax.io/docs/introduction
- Webhook retries and merchant setup: https://docs.quidax.io/docs/setting-up-webhook

## Mandatory enablement gates

The migration does not enable any stablecoin route. The live database currently has USDT and USDC configured but not deposit-enabled or regulatory-approved, and the `financial_networks` table has no configured networks. The Quidax provider is inserted as `PENDING_REVIEW`.

Before a route can appear in the broker proposal flow, Finance/Compliance must:

1. Complete Quidax merchant onboarding and configure the secrets above.
2. Confirm Quidax-supported assets and networks for the merchant account.
3. Add the supported network records and asset/network mappings to the shared financial registry.
4. Review each asset and network for regulatory eligibility.
5. Enable the relevant Quidax capabilities for the exact asset/network and jurisdiction.
6. Approve a `broker_payment_rail_rules` row for the exact country, asset, network, provider and operation.
7. Verify the broker's financial identity, country and AML status in `broker_financial_profiles`.

No client-provided country field can override the verified country on the financial profile. A stablecoin route is never assumed to be legal or available in every country.

## Current currency and FX boundary

Broker mission pricing snapshots currently use the verified mission wholesale quote in USD. Stablecoin collection is therefore only enabled for USD-denominated mission quotes. Bank collection instructions are currently restricted to verified USD bank destinations.

The repository and retrieved prior project context did not establish a callable 15D FX quote endpoint, authentication contract, quote expiry or fee schema. Do not hardcode an exchange rate or enable NGN-to-USD / USD-to-NGN conversion until that existing FX contract is located and verified. NGN bank details can be registered and held pending review, but an NGN payment instruction is not issued from a USD quote by pretending a conversion has occurred.

## Commission wallet and settlement controls

When the existing mission commission trigger inserts a pending broker commission, the new database trigger posts a balanced journal:
- Debit platform broker commission expense.
- Credit the broker's pending commission liability.

A service-role-only RPC, `broker_settle_commission(p_commission_id, p_verification_reference)`, moves a commission from pending to available only after the trusted Finance/Strategic Authority process has verified settlement evidence. It is not exposed to broker clients. The `broker_wallet_balances` view reports posted pending, available and reserved balances from the shared ledger.

Broker markup is stored in immutable pricing snapshots and separately recorded as a `BROKER_MARKUP_EARNED` event after a matching mission payment is verified. That event is traceability, not proof that the markup is already withdrawable. It is deliberately not credited to the commission wallet until the correct custody and mission-funds allocation process is implemented.

## Bank collection and payout destinations

Bank account details submitted by brokers are encrypted before storage and displayed masked in the finance desk. New destinations start as `PENDING`; they are not eligible for mission collection or payout until a trusted verification workflow marks them `VERIFIED`.

A bank mission instruction is unique to its mission, quote and collection destination. It contains a unique payment reference and an encrypted snapshot of the destination details. Only a country-approved USD bank collection rail can currently be issued from a USD quote. The service-role-only RPC `broker_confirm_bank_mission_payment` is intended for the authorized Finance Ops/ICC verification path after independent bank settlement evidence has been checked.

## Withdrawals remain disabled

The schema includes payout beneficiaries and withdrawal requests, but there is no live withdrawal endpoint. Do not enable withdrawals until the system has:
- atomic available-balance reservation and release;
- provider selection and idempotent payout submission;
- provider transaction re-query and settlement confirmation;
- reconciliation for success, failure, reversal and timeout;
- approved country/currency/provider payout rules;
- role enforcement so only the designated finance authority can approve disbursement.

A bank account number, provider transfer reference, or broker acknowledgement is not settlement proof.

## Apply and verify

1. Review the SQL migration against the live schema in a non-production database first.
2. Apply the migration through the normal Supabase migration/release process only after approval.
3. Deploy the Worker from the PR after checks pass.
4. Set the Worker secrets and configure the Quidax webhook.
5. Keep Quidax and all rails in pending/disabled state until each enablement gate above is completed.
6. Run test-mode deposits and duplicate-webhook tests before production activation.

No production database migration, provider call, secret configuration or live payout was performed as part of preparing this branch.
