# 15D Wings Mail Studio — GAS Delivery and Mission-Aware Composer

**Status:** Approved implementation direction; design contract  
**Repository branch:** `repair/phase-1-auth-security-premium-email`  
**Provider:** Google Apps Script Web App (regular personal Google account)  
**Initial active sender:** `ops@15dwings.com.ng` only  
**Production safety:** This document does not deploy GAS, change secrets, or mutate production Supabase.

## 1. Product behaviour

The Mail Studio is an authenticated, mission-aware communication composer. It is not a free-form tool for asserting operational facts.

### Sending identity and owner copy
- The initial From address is resolved server-side as `ops@15dwings.com.ng`.
- The sender's copy address is resolved from the authenticated Supabase user's verified account email / broker profile. The browser cannot substitute another person's address.
- The sender can choose **CC** or **BCC** for their own registered address. Default: **BCC** to avoid exposing the broker's private address to the external recipient.
- If the account email is unconfirmed or unavailable, block sending and require account correction; do not silently omit the copy.
- The registered address is an additional recipient, and must be included in quota accounting and audit records.

### Mission lookup
1. User enters a mission ID and the recipient email they intend to contact.
2. Worker validates the Supabase access token and resolves the authenticated user.
3. Worker checks mission access through the actual broker/mission relationship in the deployed schema.
4. Worker confirms the supplied recipient email is associated with that mission in an authorized recipient/client/contact record.
5. Worker returns only the mission fields allowed for that actor and communication purpose.
6. If the mission ID, actor entitlement, or recipient association cannot be established, no mission data is returned and no send is permitted.

The live schema has now been inspected read-only. `public.missions` has `id` (text), `broker_id` (text), `client_email` (text), `client_name` (text), `client_id` (uuid), route fields, `legs` (jsonb), `status`, payment fields and other mission state. `public.brokers` has `id` (uuid), `auth_user_id` (uuid), and email/profile fields. There is no declared foreign key from `missions` to `brokers` or `clients`; the existing broker ownership convention is therefore a logical relationship that must be validated explicitly (candidate: `missions.broker_id = brokers.id::text` and `brokers.auth_user_id = authenticated user ID`). The recipient email must match the mission's `client_email` exactly after normalization, with any `client_id` cross-check only after its actual semantics are confirmed. `broker_clients` and legacy `clients` are separate models; do not assume they are interchangeable. Before relying on the candidate ownership join, test it against known broker-owned missions and confirm the intended assignment rules. The `missions` table has RLS enabled but the earlier audit found no policies, so browser-side direct reads are not an acceptable implementation. Do not guess column names or fall back to email-only ownership.

### Editable mission fields
- Database values are inserted into the composer as initial values / merge fields.
- The sender may edit the wording and presentation of the email.
- Editing the draft never writes back to the mission, payment, aircraft, operator, or compliance records.
- Distinguish **verified database facts** from **sender-authored commentary** in the editor and audit snapshot.
- Sensitive fields (payment status, funding, aircraft/tail assignment, operator/AOC, permits, dispatch/PIC release) are included only when the source table and status semantics have been verified and the actor is allowed to disclose them.
- Missing or null fields are omitted. No sample defaults, invented values, or optimistic status badges.

## 2. Rich composition

The composer should support:
- Rich text: paragraphs, headings, bold, italic, underline, lists, links, block quotes, and tables.
- Rich media: inline images hosted on approved storage or safe external HTTPS URLs; attachments with file-name/type/size validation.
- Tenant branding: approved logo, brand name, colors, footer, reply-to and support contact.
- Template library with reusable blocks and explicit merge fields.
- Desktop/mobile preview and send preview.
- Plain-text alternative generated from sanitized rich content.

Security requirements:
- Sanitize HTML on the server using a strict allowlist. Remove scripts, event handlers, forms, iframes, embedded objects, unsafe CSS, and javascript/data URLs.
- Escape all mission and user text inserted into HTML.
- Validate media URLs and attachment content types; enforce configurable per-file and total-message size caps.
- Do not permit executable attachments. Reject HTML/SVG uploads unless safely rasterized or otherwise explicitly sanitized.
- Do not load arbitrary remote tracking pixels.
- Record attachment hashes and storage references; do not place service credentials or private storage tokens in email HTML.

## 3. Delivery topology

```text
Authenticated Mail Studio
       |
       | Supabase JWT + mission ID + recipient + draft + idempotency key
       v
Cloudflare Worker /api/comms/*
       |
       | validate JWT, profile, mission access, recipient relationship
       | resolve sender + owner CC/BCC + tenant template
       | sanitize HTML, validate attachments, persist send intent
       v
GAS Web App (server-to-server signed request)
       |
       | validate HMAC/shared secret, timestamp, nonce, idempotency
       | check allowlisted From against GmailApp.getAliases()
       | check MailApp.getRemainingDailyQuota()
       v
Gmail / Google delivery
       |
       v
Structured provider result -> Worker audit/send log -> UI status
```

The browser must never call GAS directly. Remove localStorage webhook overrides, fixed GAS URLs, and `no-cors`. Worker must check GAS HTTP status and response schema; GAS must return a structured accepted/rejected result. An accepted send request is not proof of inbox delivery.

## 4. GAS contract

GAS accepts only signed Worker requests. Required fields:
- `request_id` / idempotency key
- `issued_at` and nonce
- `from_address` (must match the server-side allowlist and an actual configured Gmail alias)
- `to`, `cc`, `bcc`
- `subject`
- sanitized `html_body` and `text_body`
- validated attachment descriptors or bounded base64 payloads
- optional `reply_to` and display name, subject to server policy

GAS must:
- Reject expired/replayed requests and duplicate idempotency keys.
- Never accept an arbitrary sender just because the request contains it.
- Confirm `ops@15dwings.com.ng` appears in `GmailApp.getAliases()` before using it as `from`.
- Count To + CC + BCC recipients against quota; check remaining daily quota before sending.
- Use `GmailApp.sendEmail` when alias-specific From is required.
- Return JSON with request ID, accepted/rejected status, provider reference where available, and safe error code.
- Avoid returning secrets, raw exception traces, or recipient personal data unnecessarily.

## 5. Domain registration lifecycle

Registration is allowed immediately, but does not grant sending authority.

`PENDING -> DNS_PENDING -> VERIFIED -> PROVIDER_PENDING -> ACTIVE`

Failure/administrative states: `FAILED`, `SUSPENDED`, `REVOKED`.

Activation requires:
1. Unique TXT challenge proving domain control.
2. SPF and DKIM configuration and alignment checks.
3. DMARC guidance/check.
4. A Google-authorized send-as address or separately connected authorized Google sender.
5. Test message and administrative approval.

Domain verification is not equivalent to Gmail sender authorization. Until `ACTIVE`, all mail continues through the 15D-managed `ops@15dwings.com.ng` sender. No From spoofing.

## 6. Data and audit model (migration proposal, not applied)

Use dedicated records rather than overloading broker or mission rows. The existing `occ_mail_outbox` table is an OCC-specific queue with a distinct authentication/ownership model; do not reuse it for broker Mail Studio until its ownership, worker and policy semantics are deliberately unified. The broker mail feature needs its own isolated records:
- `mail_sender_domains`: tenant/broker owner, normalized domain, status, DNS challenge hash, SPF/DKIM/DMARC evidence, Google sender reference, verified/approved timestamps, audit actor.
- `mail_sender_addresses`: tenant, address, sender type, provider identity reference, status, approved From flag.
- `mail_templates`: tenant/platform scope, name, subject, HTML/text body, allowed merge fields, version, active flag.
- `mail_send_requests`: idempotency key, actor auth UID, tenant/broker, mission, recipient, owner-copy mode/address, sender identity, template/version, content snapshot/hash, status, provider reference, error code, timestamps.
- `mail_send_attachments`: send request, storage key, file name, MIME, size, SHA-256.
- Append-only `mail_audit_events`: actor, action, entity, before/after metadata where safe, request ID, timestamp.

RLS must be tenant-scoped and actor-scoped. Only server-side trusted code can transition sender domains to verified/active or mark provider send accepted. No public insert/update to status fields.

## 7. Delivery operations

- Queue sends; enforce per-account and global quota ceilings below Google's hard quota.
- Include owner CC/BCC recipients in quota calculations.
- Retry only transient failures with bounded exponential backoff; do not retry permanent rejection.
- Dead-letter exhausted sends and expose actionable status.
- Store provider acceptance separately from delivery/bounce/complaint state. Do not label accepted as delivered.
- Audit all send attempts, including denied attempts, without logging secrets or full sensitive message bodies.
- Idempotency key prevents duplicate sends from double-clicks, retries, and network timeouts.

## 8. Known blockers before end-to-end code implementation

- Confirm `ops@15dwings.com.ng` is returned by `GmailApp.getAliases()` on the executing personal Google account.
- Inspect the live Supabase schema to identify authoritative mission ownership and recipient email relations. The repository currently has schema drift and legacy mission references; do not invent a mission query.
- Confirm approved storage bucket and limits for inline media/attachments.
- Define the broker/tenant permission that grants access to the Mail Studio and its templates.
- Configure Worker secrets and GAS shared signing secret outside source control.

No production migrations, GAS deployment, secrets, or database rows are changed by this design document.


## 9. GAS relay implementation artifact

A first signed-relay implementation is committed at `gas/Code.gs` on the repair branch. It:
- Accepts a signed envelope and validates HMAC-SHA256 using the GAS Script Property `GAS_HMAC_SECRET`.
- Rejects stale requests and short-term nonce replays.
- Uses `ops@15dwings.com.ng` only, and checks that it is present in `GmailApp.getAliases()`.
- Sends To, CC and BCC in one GmailApp send call; no fixed internal recipients remain.
- Supports sanitized HTML/text bodies, validated attachments and inline raster images.
- Checks remaining daily recipient quota and returns structured result codes.
- Uses Apps Script Cache as a secondary short-lived idempotency guard. The Worker database must remain the durable idempotency authority.

### Deployment checklist (not yet performed)
1. Copy `gas/Code.gs` into a new version of the existing Apps Script project.
2. In Apps Script Project Settings > Script Properties, set `GAS_HMAC_SECRET` to a strong random secret (at least 32 characters). Do not commit it or send it through chat.
3. Confirm the executing Google account returns `ops@15dwings.com.ng` from `GmailApp.getAliases()`. If it does not, configure/verify the Send mail as alias in Gmail first.
4. Optionally set `MAIL_AUDIT_SPREADSHEET_ID` to a dedicated audit spreadsheet ID. The script logs metadata only.
5. Deploy a new Web App version executing as the configured account. Keep the deployment URL in a Worker secret/configuration, not frontend code.
6. Do not switch the production frontend to the new relay until the Worker route is implemented and HMAC contract tests pass.

The GAS script is a repository artifact only. It has not been copied into Apps Script, deployed, or connected to production.


## 10. Secure Worker relay implementation (repair branch)

The repair branch routes the browser mail client through authenticated Worker endpoints. The browser does not call GAS directly and cannot select the sender or an arbitrary internal-copy address.

Worker behavior:
- Validates the Supabase access token through Supabase Auth `/auth/v1/user`.
- Requires a confirmed account email and resolves exactly one broker profile by `brokers.auth_user_id`.
- Uses the authenticated account email as the broker's CC/BCC copy address (BCC by default).
- Resolves the recipient from the mission's registered `client_email`; an optional submitted recipient must match it.
- Requires mission ownership through `missions.broker_id = brokers.id`. The `missions.broker_id` column is now UUID-typed with a foreign key to `brokers.id`.
- Accepts the same HTML document shown in the live composer preview. The Worker sanitizes it using an HTML tag allowlist and a restricted inline-CSS property/value allowlist before sending; scripts, forms, embedded content, event handlers and unsafe URL/CSS constructs are removed.
- Sends a plain-text alternative alongside the sanitized HTML body.
- Signs the exact serialized mail payload using HMAC-SHA256 with the canonical string `timestamp + newline + nonce + newline + payload`.
- Requires GAS to return HTTP success and JSON `result: "accepted"`; provider acceptance is not represented as inbox delivery.
- Uses the dedicated `premium_mail_outbox` table and unique request ID for durable idempotency and provider response state.
- Exposes an authenticated `POST /api/comms/test` endpoint that can send a test message only to the broker's own confirmed account email.

### Database state

The following migrations have been applied to the connected Supabase project and committed on the repair branch:
- `20261208230000_premium_mail_outbox.sql` — server-only outbox with RLS enabled.
- `20261208233000_premium_mail_test_delivery_support.sql` — supports test mail rows without a mission reference.
- `20261208235000_missions_broker_uuid_ownership.sql` — converts `missions.broker_id` to UUID and adds a foreign key to `brokers.id`.
- `20261208240000_mission_broker_owner_assignment_trigger.sql` — automatically records the matching broker UUID for authenticated broker mission inserts/ownership updates and rejects cross-broker assignment attempts.

Live verification confirms the ownership column is UUID-typed and the foreign key exists. All 117 legacy mission rows remain unassigned (`broker_id IS NULL`). No historical ownership was inferred or backfilled. Each legacy mission still needs an authoritative broker-to-mission assignment before its broker can send mission mail.

### Required Cloudflare and GAS verification

- `GAS_WEBHOOK_URL` is set in `wrangler.toml` to the supplied Apps Script deployment endpoint.
- `ALLOWED_ORIGINS` is configured for `https://broker.15dwings.com.ng`.
- `GAS_HMAC_SECRET` must remain a Cloudflare secret and match the Apps Script Script Property exactly.
- Confirm the deployed GAS endpoint is running the exact `gas/Code.gs` version and that `ops@15dwings.com.ng` is available through `GmailApp.getAliases()`.
- Run typecheck/build, deploy the repair branch to a staging Worker, and test the authenticated mail-test endpoint before production rollout.

The Supabase migrations above are applied. The Cloudflare Worker has **not** been deployed, the live GAS deployment and alias have **not** been independently verified, and no test email has been sent.
