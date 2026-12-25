# Architecture — Dellivery NDR Rescue

## System flow

```mermaid
flowchart TD
  TMS[TMS sandbox] -->|ndr.created webhook| WH[Webhook API]
  TMS -->|bounded polling| POLL[Scheduled poll worker]
  WH --> DB[(PostgreSQL)]
  POLL --> DB
  DB --> AGENT[Agent orchestrator]
  CHAT[Signed customer web chat] --> AGENT
  EVAL[Evaluation API] --> AGENT
  AGENT --> PII[PII masking and safety guardrails]
  PII --> EXTRACT[Outcome extraction]
  EXTRACT --> LEDGER[Durable TMS operation ledger]
  LEDGER -->|read-before-retry| TMS
  LEDGER --> DB
  DB --> OPS[Operations console]
  OPS -->|takeover and operator reply| DB
```

The customer interface is a WhatsApp-style web chat. It is not a live WhatsApp Business integration; a provider and approved credentials would be a separate channel adapter.

## Application modules

- `src/server/tms`: typed sandbox client, shared sliding-window rate limiter, pagination, retry policy and write reconciliation.
- `src/server/agent`: language detection, deterministic extraction, optional masked-text model adapter, localized templates and policy guardrails.
- `src/server/security`: AES-256-GCM field encryption, signed customer links and internal route signatures.
- `src/server/services`: persistence and conversation workflow orchestration.
- `src/app/api`: evaluator, customer chat, operations, webhook and scheduler boundaries.
- `src/db/schema.ts`: typed PostgreSQL schema; the initial SQL migration is under `src/db/migrations`.

## Database model

| Table | Purpose |
|---|---|
| `brands` | Brand identity and tone/language/action configuration. |
| `tenant_credentials` | Encrypted TMS API key, referenced by a one-way tenant hash. |
| `shipments` | Tenant, AWB, NDR ID, reason code and redacted shipment metadata. |
| `shipment_private_data` | Encrypted name, phone, delivery address, landmark and PIN code. |
| `conversations` | Conversation state, language, reminder, opt-out and human takeover. |
| `messages` | Encrypted original body and redacted display/search body. |
| `agent_outcomes` | Structured extraction, encrypted sensitive payload and confirmation time. |
| `timeline_events` | Append-only redacted shipment/conversation audit events. |
| `tms_operations` | Durable idempotency ledger, retries and reconciliation state. |
| `tms_rate_limit_events` | Shared per-credential sliding-window request history. |
| `tms_poll_cursors` | Next NDR feed page to process per tenant. |
| `scheduled_jobs` | Deduplicated reminder jobs and worker state. |

## Engineering trade-offs

### Rate limiting

The sandbox ceiling is 30 requests/minute/key. The production adapter defaults to 25. PostgreSQL stores SHA-256 credential hashes and uses a transaction advisory lock to coordinate serverless instances. The in-memory limiter is only for tests and local development.

### Safe writes

The intended write is persisted before the request with a deterministic idempotency key. POST 429 responses can retry using `Retry-After`. POST 5xx/network failures are ambiguous: shipment state is read and its timeline checked before retrying the same key. If the outcome remains uncertain, the conversation is handed to operations rather than reporting an unconfirmed success.

### Privacy

Names, phone numbers, emails, pincodes and common address patterns are masked before optional third-party model calls. Original message bodies, customer fields and TMS credentials are encrypted with AES-256-GCM. Timeline and routine log payloads store redacted facts. Encryption-key rotation remains an operator responsibility.

### Agent safety

Deterministic rules handle STOP, refund/discount requests, common delivery slots, prepaid intent and explicit RTO requests. The optional model receives only masked text and returns a schema-validated candidate. Application code validates date, pincode, serviceability and allowed action before a TMS write. The model cannot call TMS directly.

### Human takeover

The takeover flag is persisted per conversation. AI replies are paused while an operator owns the case. Operator replies are encrypted, displayed in the customer web chat and recorded in the timeline.

### Hosting and background work

The Next.js app is serverless. PostgreSQL is the durable state store. A scheduler (cron-job.org) calls `POST /api/jobs/tick` every five minutes with `Authorization: Bearer <CRON_SECRET>`. Each tick processes at most three NDR pages per tenant and a bounded batch of due reminders.

### No reply

One reminder is sent after 30 minutes. If the customer is still silent an hour later, the conversation is marked handed off for the NDR team.

## Known limits

- Intent extraction is rule-based and tuned on the pilot conversations; unfamiliar phrasing gets a clarifying question.

- Web chat is not WhatsApp Business; actual WhatsApp delivery requires a provider adapter.
- Pincode writes proceed only when the TMS response contains an explicit positive serviceability value.
- Customer chat links expire after seven days.
- Operations access uses one deployment-configured token; production identity should use role-based authentication.
- Raw pilot conversations are used by the offline evaluator and are not copied into the database or committed.
