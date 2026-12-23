# Dellivery NDR Rescue

A multilingual, privacy-first NDR rescue workflow for the India AI Open Round 2 solo hackathon.

Application flow: TMS NDR feed → agent orchestrator → WhatsApp-style web chat → TMS write-back → operations console.

## Milestone status

| Milestone | Status |
|---|---|
| M1 — scaffold, schema and discovery | Implemented; automated CI verification pending |
| M2 — resilient TMS client | Implemented; unit tests added; runtime verification pending |
| M3 — multilingual agent, safety and evaluation APIs | Implemented on the feature branch; runtime verification pending |
| M4 — customer chat and operations console | In progress |
| M5 — evaluation harness, architecture docs and deployment | Planned |

## Stack

- Next.js 16.5.3 and TypeScript
- PostgreSQL (Supabase-compatible) and Drizzle ORM
- Zod for runtime validation
- Tailwind CSS
- Vitest
- GitHub Actions CI

## Local setup

**Prerequisites:** Node.js 22.13 or newer, npm and PostgreSQL.

1. Copy the environment template: `cp .env.example .env.local`.
2. Set `DATABASE_URL` and `APP_ENCRYPTION_KEY` in `.env.local`. Never commit real secrets.
3. Install dependencies: `npm install`.
4. Generate and apply migrations: `npm run db:generate && npm run db:migrate`.
5. Start the application: `npm run dev`.

The app runs at `http://localhost:3000`; `GET /api/health` provides a basic health response.

## Evaluation API

Set `ENABLE_EVAL_HOOKS=true` only in a controlled evaluation environment. The hooks return 404 when disabled.

Create a conversation:

```http
POST /api/eval/conversations
Content-Type: application/json

{
  "awb": "DLVSAMPLE100000",
  "tms_api_key": "<sandbox-key>"
}
```

The response contains `conversation_id` and the initial reason-specific outreach message.

Send one customer reply:

```http
POST /api/eval/conversations/<conversation_id>/messages
Content-Type: application/json

{
  "text": "Tomorrow morning works"
}
```

The message endpoint performs extraction, TMS write-back/reconciliation and reply creation synchronously before returning `messages`.

## TMS sandbox contract

The adapter uses the documented routes at `https://d2fx6o52qv8n2b.cloudfront.net`:

| Operation | Route |
|---|---|
| Create tenant/key | `POST /v1/sandbox/tenants` |
| NDR feed | `GET /v1/ndr?status=open&page=1&per_page=50` |
| NDR lookup | `GET /v1/ndr?awb=...` |
| Shipment and timeline | `GET /v1/shipments/{awb}` |
| Schedule reattempt | `POST /v1/shipments/{awb}/reattempt` |
| Update address | `POST /v1/shipments/{awb}/address` |
| Switch to prepaid | `POST /v1/shipments/{awb}/payment-mode` |
| Confirm RTO | `POST /v1/shipments/{awb}/rto` |
| Opt out | `POST /v1/shipments/{awb}/opt-out` |
| Pincode serviceability | `GET /v1/pincodes/{pincode}` |
| Register webhook | `POST /v1/webhooks` |

Authenticated calls use `Authorization: Bearer <key>`. Writes use `Idempotency-Key`. The configured cap is 25 requests/minute/key, below the sandbox ceiling of 30. GET requests retry transient failures; POST 429 responses may be retried using `Retry-After`; ambiguous POST 5xx/network failures are reconciled by reading shipment state before retrying the same key.

## Privacy and safety

- Customer name, phone and address values are stored in AES-256-GCM ciphertext columns.
- Operational messages and timeline payloads use redacted representations.
- Third-party model requests receive masked text only; placeholder maps remain in server memory.
- The default model provider is `mock`; an optional OpenAI adapter can be configured with `LLM_PROVIDER=openai`, `LLM_API_KEY` and `LLM_MODEL`.
- The agent must never promise refunds, discounts, coupons or free delivery.
- STOP is persisted locally before the TMS opt-out call and prevents further AI messages.
- Evaluation hooks are disabled by default.

## Test logins

Not available yet. Operator authentication and roles are part of M4. No demo credentials are hard-coded.

## AI usage log

| Area | Usage |
|---|---|
| Discovery | AI assistance organized the supplied brief/transcript; JSONL counts were computed from pilot files. |
| Scaffold and integration | AI assistance drafted TypeScript, database schema, TMS adapter, privacy helpers, agent logic and tests. |
| Runtime inference | Mock/deterministic extraction is the default. OpenAI calls are optional and receive redacted text only. |
| Customer data | Raw pilot records are not committed. TMS credentials are stored encrypted; customer PII is never intentionally written in cleartext to timeline/log fields. |

## Project documents

- [Discovery note](./docs/discovery.md)
- [Architecture and trade-offs](./ARCHITECTURE.md) — forthcoming in M5
