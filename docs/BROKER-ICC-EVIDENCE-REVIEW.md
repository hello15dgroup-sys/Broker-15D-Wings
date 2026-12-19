# Broker Compliance Evidence and ICC Manual Review

## Intake

The Broker Portal Integrity workspace accepts broker evidence categories:

- Government-issued identity
- Company registration
- Directors / beneficial ownership
- Brokerage authorisation (where applicable)
- Principal / operator mandate
- Bank account ownership
- Signed declarations and agreements
- Other compliance evidence

Uploads are restricted to PDF, JPEG, PNG and WEBP, capped at 20 MB, checked against file signatures, SHA-256 hashed and stored in the existing private `OPERATOR_DOCS` R2 bucket under the `brokers/` prefix.

The server resolves the broker identity from Supabase Auth. An individual broker may submit their own evidence. An organisation's compliance documents require an active organisation administrator; a browser-supplied broker ID is never trusted.

## Review model

Uploads are associated with the shared Mission Integrity identity model:

- `identity_subjects` / `identity_subject_links`
- `identity_verification_cases` with purpose `BROKER_ONBOARDING`
- `identity_verification_evidence`
- `identity_verification_audit_events`

The evidence case is set to `PENDING_REVIEW` and `REFER`. The Broker Worker calls the shared Document Intelligence Worker through the Cloudflare service binding and requires API contract `3.2.0`. It records a limited extraction summary (including masked document-number suffix only), confidence, expected-type checks and unreadable-field warnings. A provider error, contract mismatch or inconclusive extraction remains `PENDING_REVIEW` and is shown to ICC. Regardless of extraction outcome, ICC must inspect the original file and independently verify authenticity, identity, authority and applicable records. AI extraction is assistive, never an approval.

## ICC bridge

The Broker Worker exposes signed service-to-service ICC endpoints for the manual-review queue, original evidence retrieval and approve/reject decisions. The ICC Worker must authenticate the staff session, require AAL2 and the active global `COMPLIANCE_INTEGRITY` role, then sign the upstream request using a shared secret.

Configure `BROKER_COMPLIANCE_SHARED_SECRET` as a Cloudflare Worker secret. The identical secret must be configured on the ICC Worker. Never expose it to browser code or commit it.

The ICC Worker sends timestamp, one-time nonce and body-hash HMAC headers. The Broker Worker verifies the signature and consumes the nonce through `icc_authority_request_nonces`.

## Decision boundary

ICC approval marks the broker onboarding identity evidence case as `VERIFIED` and its received evidence as `VALIDATED`. It does not activate the broker account, alter platform access, grant team permissions, clear AML/CTF, verify a principal mandate for a particular mission, or clear the Mission Integrity Decision Engine.

A rejected case remains rejected until a new controlled evidence submission/review case is opened. Account eligibility and mission-specific integrity gates remain independent.

## Deployment prerequisites

- The shared Mission Integrity and ICC nonce tables must exist in the connected Supabase project. The Broker Worker must have the `DOCUMENT_INTELLIGENCE` service binding to the `document-api` Worker.
- The existing private R2 bucket binding `OPERATOR_DOCS` must be present.
- Configure `BROKER_COMPLIANCE_SHARED_SECRET` as a Worker secret.
- Configure the matching secret and `BROKER_COMPLIANCE_API_URL` on the ICC Worker.
- Deploy Broker Worker and ICC Worker only after CI and the end-to-end security review pass.

No production secret configuration, database mutation or Worker deployment is included in this change.