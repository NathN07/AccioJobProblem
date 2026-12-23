# Dellivery NDR Rescue

A multilingual, privacy-first NDR rescue workflow for the India AI Open Round 2 solo hackathon.

Application flow: TMS NDR feed → agent orchestrator → WhatsApp-style web chat → TMS write-back → operations console.

## Milestone status

| Milestone | Status |
|---|---|
| M1 — scaffold, schema and discovery | Implemented; automated checks pending |
| M2 — resilient TMS client | Implemented on this branch; automated verification pending |
| M3 — multilingual agent, safety and evaluation APIs | Next |
| M4 — customer chat and operations console | Planned |
| M5 — evaluation harness, architecture docs and deployment | Planned |

## Stack

- Next.js 16.5.3 and TypeScript
- PostgreSQL (Supabase-compatible) and Drizzle ORM
- Zod for runtime validation
- Tailwind CSS
- Vitest
- GitHub Actions for CI

## Local setup

**Prerequisites:** Node.js 22.13 or newer, npm and PostgreSQL.

1. Copy the environment template: cp .env.example .env.local.
2. Set DATABASE_URL in .env.local. Never commit real secrets.
3. Install dependencies: npm install.
4. Generate and apply the initial migration: npm run db:generate && npm run db:migrate.
5. Start the app: npm run dev.

The app runs at http://localhost:3000; GET /api/health provides a basic health response.

## Environment

See .env.example. Evaluation hooks are disabled by default. The TMS client receives the sandbox key at request time; keys are not written to logs or persisted as plaintext.

## TMS sandbox contract

The adapter uses these documented routes at https://d2fx6o52qv8n2b.cloudfront.net:

| Operation | Route |
|---|---|
| Create tenant/key | POST /v1/sandbox/tenants |
| NDR feed | GET /v1/ndr?status=open&page=1&per_page=50 |
| NDR lookup | GET /v1/ndr?awb=... |
| Shipment and timeline | GET /v1/shipments/{awb} |
| Schedule reattempt | POST /v1/shipments/{awb}/reattempt |
| Update address | POST /v1/shipments/{awb}/address |
| Switch to prepaid | POST /v1/shipments/{awb}/payment-mode |
| Confirm RTO | POST /v1/shipments/{awb}/rto |
| Opt out | POST /v1/shipments/{awb}/opt-out |
| Pincode serviceability | GET /v1/pincodes/{pincode} |
| Register webhook | POST /v1/webhooks |

Authenticated calls use Authorization: Bearer <key>. TMS writes use Idempotency-Key. The configured cap is 25 requests/minute/key, below the sandbox ceiling of 30. POST 429s may be retried with Retry-After; ambiguous POST 5xx/network failures are surfaced so the caller can read shipment state before retrying with the same key.

## Privacy and safety

- Customer identifiers and address fields have dedicated ciphertext columns.
- Application code must encrypt sensitive values before insertion; the schema does not encrypt by itself.
- Routine logs and timeline payloads must contain only redacted values.
- The agent must never promise refunds, discounts or free delivery.
- STOP must invoke the TMS opt-out operation and block future outreach.

## Test logins

Not available yet. Authentication and operator roles are part of M4. No demo credentials are hard-coded.

## AI usage log

| Area | Usage |
|---|---|
| Discovery | AI assistance organized the supplied client brief/transcript; JSONL record counts and label distributions were computed from the supplied pilot files. |
| Scaffold and TMS client | AI assistance drafted the initial TypeScript, schema, API adapter and tests. |
| Runtime inference | No live customer-facing LLM calls are implemented yet. The configured provider remains mock. |
| Customer data | Raw pilot records are not committed to the repository. Future model prompts must receive redacted data only. |

## Project documents

- Discovery note: docs/discovery.md
- ARCHITECTURE.md — planned for M5
