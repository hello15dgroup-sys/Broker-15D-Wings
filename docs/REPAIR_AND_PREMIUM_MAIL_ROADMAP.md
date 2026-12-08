# Broker Portal Repair and Premium Identity & Mail Roadmap

**Target repository:** `hello15dgroup-sys/Broker-15D-Wings`  
**Working branch:** `repair/phase-1-auth-security-premium-email`  
**Baseline:** `main` (reviewed 2026-12-08)  
**Production safety:** No production Supabase migration, deployment, secret change, or data mutation is authorized by this branch task.

## Delivery principles

1. Supabase Auth is the only identity/session authority. Browser-generated OTPs, static bypasses, timestamp tokens, and simulated auth success are not authentication.
2. The authenticated Supabase user ID is the identity key. Email is a contact attribute, not an authorization boundary.
3. Broker profile, organization identity, verification state, and mail-domain ownership are separate records and separate trust decisions.
4. No client-supplied field may mark a broker/operator verified, settle a mission, or alter aircraft allocation.
5. All privileged writes occur through authenticated, authorization-checked server/edge functions or narrowly scoped database functions.
6. Keep an auditable trail. Never silently convert provider failures into success.

## Phase 1 — Security and identity repair

### P1.1 Authentication
- Remove browser-generated OTP codes and static bypasses.
- Remove fake success responses from Worker and Express auth endpoints.
- Use Supabase Auth password signup/sign-in and Supabase's email OTP/magic-link verification flow as configured by the project.
- Google OAuth must return through the same Supabase session lifecycle. Never mint a parallel token.
- Validate bearer JWTs server-side with Supabase Auth before profile, broker, operator, or mission actions.
- Rate-limit sensitive endpoints and return generic authentication errors where appropriate.

### P1.2 Broker profile identity
- Bind each broker profile to `auth.uid()` through `brokers.auth_user_id`.
- Replace email-only profile reads/writes with authenticated-user lookup.
- Remove local JSON/disk broker records as an authority; retain only explicit migration/import tooling if needed.
- A broker's verified legal identity must not be silently overwritten by OAuth provider metadata or a later editable profile form.

### P1.3 Verification and privileged operations
- Disable self-service operator verification. Submitted operator data creates a pending verification request only.
- Only the authorized document-intelligence / compliance workflow may advance operator verification.
- Restrict/rewrite dangerous SECURITY DEFINER RPCs. In particular:
  - `confirm_transfer_transaction` must not accept caller-asserted payment amount as settlement proof. It must consume authoritative, reconciled payment evidence.
  - `client_select_mission_aircraft` must validate the actual access credential and mission entitlement, or move behind a trusted authenticated service.
- Review function EXECUTE grants individually; do not blindly revoke all advisor findings without checking legitimate callers.

### P1.4 RLS
- Fix broker profile policies to compare `brokers.auth_user_id = auth.uid()`, not `brokers.id = auth.uid()`.
- For broker-owned child tables, authorize through an `EXISTS` join from `broker_id` to the broker row whose `auth_user_id = auth.uid()`.
- Restrict fleet visibility to the intended authorized/verified actor classes.
- Add narrowly scoped policies or route reads/writes through trusted server functions for mission/payment tables. Do not expose broad direct write access.
- Review SECURITY DEFINER views and function search paths with least-privilege semantics.

### P1.5 Runtime consolidation
- Choose one production runtime and implement every frontend API route there.
- The current Express dev server and Cloudflare Worker are divergent. Express routes do not exist in Worker merely because they exist in `server.ts`.
- Ensure build artifacts/source maps are not served as public static assets.
- Check every external call's HTTP status and schema before returning success.

## Premium feature stream — identity-first onboarding

### Name must be collected for every authentication method
- Email/password signup asks for **legal first name** and **legal last name** before account creation.
- Google OAuth signup also asks for those names. Provider-provided `name` / `full_name` is a suggested prefill only, not a substitute for explicit confirmation.
- Returning Google users with no complete broker profile are routed to a mandatory profile-completion gate before portal access.
- Store the requested names in Supabase Auth user metadata at signup where supported, then create/update the broker profile using the verified Supabase user ID.
- Never default a person's name to `15D Group`, `15D Group Principal`, an email local-part, or a fabricated identity.
- Existing legacy profiles with placeholder names should be marked `profile_completion_required`; do not overwrite legal identity without user confirmation and audit.
- Organization/company name is a separate optional/required field according to broker onboarding policy; it is never substituted for a person's legal name.

## Premium Mail Studio — Google Apps Script primary, domain-aware mail

### Confirmed provider and sender policy
- Primary delivery provider: the existing Google Apps Script (GAS) Web App, executed by a regular personal Google account.
- Initial active From identity: `ops@15dwings.com.ng` only. It must be confirmed as an alias returned by `GmailApp.getAliases()` in the executing account.
- No additional 15D-managed aliases are active until explicitly configured and tested in that Google account.
- Customer-owned sender domains may be registered, but remain `PENDING` / `DNS_PENDING`; they cannot send until domain ownership, SPF/DKIM alignment, and a Google-authorized send-as identity are independently verified and approved.
- Never accept a client-supplied From address as authority. GAS resolves allowed aliases from server-side configuration and its own alias list.

### Sender choices
1. **15D-managed sender:** initially `ops@15dwings.com.ng` only.
2. **Customer-owned domain:** e.g. `operations@customer-domain.example`, registration available as pending verification only.

### Domain verification lifecycle
- `PENDING` → `DNS_PENDING` → `VERIFIED` → `ACTIVE`; failure/withdrawal states include `FAILED`, `SUSPENDED`, and `REVOKED`.
- Verify domain ownership with a unique DNS TXT challenge.
- Require SPF and DKIM alignment for the selected mail provider; configure DMARC guidance and validate alignment before activation.
- Store domain, verified owner, DNS challenge hash, SPF/DKIM selectors/status, provider account/reference, verification timestamps, and audit actor.
- Re-check DNS periodically and suspend sending when ownership/authentication is lost.
- A user cannot send as an arbitrary From address merely by typing it into the UI.

### Sender eligibility
- For a 15D-managed address, require an approved account, permitted local-part, no reserved/protected aliases, policy acceptance, and admin approval.
- For a custom domain, require verified domain ownership and provider-level sender/domain activation.
- Enforce per-tenant sending limits, abuse controls, suppression lists, bounce/complaint handling, and audit logs.
- Keep Reply-To configurable separately from From; never spoof a third party.

### Architecture
- Replace the browser-side GAS URL/localStorage webhook with a server-side mail dispatch API.
- Keep provider credentials in Worker secrets, never in frontend code or localStorage.
- Implement a GAS delivery adapter as the primary provider. Keep the application-level mail interface provider-isolated so a future provider can be added without rewriting the composer.
- Worker calls the GAS Web App server-to-server using a signed request/shared secret held only in Worker secrets. GAS validates the signature, request timestamp/nonce, schema, and idempotency key.
- GAS must verify the requested From address against its configured allowlist and `GmailApp.getAliases()`; the initial allowlist contains only `ops@15dwings.com.ng`.
- Resolve sender identity from the authenticated tenant's sender configuration on the server; never trust a browser-supplied From address.
- Use a template registry with explicit variables, escaped HTML values, configurable brand identity, logo, colors, footer, reply-to, support contacts, and portal base URL.
- Keep event payloads typed and template-driven; do not invent mission codes, aircraft, routes, payment status, or operator details when values are absent.
- Require idempotency keys for transactional sends and persist provider message ID, status, errors, timestamps, and delivery webhooks.
- Do not claim delivery based on a browser `no-cors` request or an HTTP request that returned a non-2xx response.

### Remove hardcoding from current mail implementation
- Remove the fixed Google Apps Script URL and localStorage override.
- Remove default recipient lists and hardcoded sender claims from browser code. The platform-level active sender `ops@15dwings.com.ng` is configured server-side, not supplied by the browser.
- Remove sample mission code, route, date, aircraft, tail, operator, AOC, amount, escrow institution, and generic "settled/dispatch cleared" assertions.
- Remove the hardcoded Cloudinary hero image and development preview URL; use tenant-configured, optional assets and the configured portal origin.
- Move 15D brand defaults into centrally managed platform configuration, while tenant branding remains isolated and permission-controlled.
- Escape all user-supplied values before HTML interpolation.

## Acceptance tests

### Authentication and identity
- No static OTP works; no OTP is generated or validated in browser code.
- Invalid/missing Supabase session cannot read or update a broker profile.
- A profile can only be read/updated by its linked `auth_user_id` or an explicitly authorized admin.
- Email/password signup requires first and last name.
- Google OAuth signup requires explicit first and last name confirmation before portal access.
- OAuth metadata cannot mark KYC/operator verification true.
- A placeholder legacy name is not shown as the person's legal name and cannot bypass profile completion.

### Mail
- No frontend bundle contains provider credentials or a dispatch webhook secret.
- Unverified domains and unapproved 15D sender addresses cannot send.
- A verified customer domain can send only for its owning tenant.
- A failed provider response is returned and logged as failure.
- Duplicate idempotency key does not create duplicate transactional sends.
- Missing mission fields remain absent/neutral; no fabricated details or payment assertions.
- HTML values are escaped; tenant A cannot use tenant B's sender identity or branding.

## Rollout sequence
1. Implement and test auth/session and profile identity changes in this branch.
2. Prepare reviewed SQL migration(s) for RLS and privileged RPC repair; test against a non-production branch/database.
3. Implement server-side mail dispatch and sender/domain tables.
4. Add DNS verification workflow and provider adapter after selecting provider and confirming account capabilities.
5. Run automated tests, typecheck, build, security review, and staging smoke tests.
6. Only after explicit approval, apply reviewed migrations/deploy to production.
