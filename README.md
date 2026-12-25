# Dellivery NDR Rescue

A multilingual, privacy-first NDR rescue workflow for the India AI Open Round 2 solo hackathon.

**Flow:** TMS NDR feed → agent orchestrator → WhatsApp-style web chat → TMS write-back → operations console.

## Feature status

| Requirement | Status |
|---|---|
| M1 discovery note | Done: [docs/discovery.md](./docs/discovery.md) |
| M2 TMS client (retries, backoff, rate limit, pagination, idempotent writes) | Done |
| M3 multilingual agent (English, Hinglish, Hindi, Tamil), one reminder, polite close | Done, rule-based |
| M4 write-back and per-shipment timeline | Done |
| M5 ops console (filters, conversation view, takeover, metrics) | Done |
| M6 safety (PII masking, no refund/discount promises, STOP) | Done |
| G1 eval harness and cost per rescued shipment | Done; costs are stated assumptions |
| G2 per-brand config | Allowed actions, supported languages, reminder on/off |
| Bonus: pincode serviceability, Hindi/Tamil script replies | Done |
| Bonus: outbound voice call | Not built |
| Webhooks | Endpoint and registration built; polling is the path relied on |
| WhatsApp Business delivery | Not included; WhatsApp-style web chat |

## Evaluation results

`npm run eval` replays every customer turn of the 300 pilot conversations: gold action 300/300, slot and address fields 152/152. The rules were written and tuned against these same conversations, so this is a regression score, not an estimate for unseen customers. Unclear messages get a clarifying question instead of an action.

## Cost per rescued shipment (assumptions, not measurements)

LLM ₹0 (rule-based). Messaging assumed ₹0.15 per outbound template, at most 2 per NDR: ₹0.30. Infrastructure assumed ₹4,000 per month over 2,000 NDRs: ₹2.00. Rescue rate 61% (share of pilot conversations ending in a slot, address or prepaid outcome). (0.30 + 2.00) / 0.61 = about ₹3.8, under the ₹10 line. A real pilot rescue rate will differ: it stays under ₹10 while the rate is above 23%.

## Stack

Next.js 16.5.3, TypeScript, PostgreSQL (Neon), Drizzle ORM, Zod, Tailwind CSS, Vitest and GitHub Actions. The app is Vercel-compatible; a scheduler calls the protected job endpoint.

## Local setup

**Prerequisites:** Node.js 22.13+, npm and PostgreSQL.

1. Copy environment settings: `cp .env.example .env.local`.
2. Set `DATABASE_URL`, `APP_ENCRYPTION_KEY`, `OPS_ACCESS_TOKEN` and `CRON_SECRET`. Use unique random secrets; never commit them.
3. Install dependencies: `npm install`.
4. Apply the committed migration: `npm run db:migrate`.
5. Start the app: `npm run dev`.

The app runs at `http://localhost:3000`; `GET /api/health` is the health endpoint and `/ops` is the operations console.

## Environment

See [.env.example](./.env.example).

- `DATABASE_URL`: PostgreSQL connection string.
- `APP_ENCRYPTION_KEY`: at least 32 characters; protects customer data, messages, TMS keys and signed chat links.
- `OPS_ACCESS_TOKEN`: private operator login token, at least 24 characters.
- `CRON_SECRET`: bearer token required by `POST /api/jobs/tick`.
- `ENABLE_EVAL_HOOKS`: `false` by default; evaluation routes return 404 until explicitly enabled.
- `TMS_RATE_LIMIT_PER_MINUTE`: defaults to 25, below the sandbox limit of 30.
- `LLM_PROVIDER`: `mock` by default. Optional `openai` requires `LLM_API_KEY` and `LLM_MODEL`.

## Evaluation API

Enable eval hooks only in a controlled evaluator environment.

```http
POST /api/eval/conversations
Content-Type: application/json

{"awb":"<AWB>","tms_api_key":"<sandbox-key>"}
```

Returns `conversation_id` and a reason-specific initial message.

```http
POST /api/eval/conversations/<conversation_id>/messages
Content-Type: application/json

{"text":"Tomorrow morning works"}
```

The message response is returned after extraction, required TMS write-back/reconciliation and reply persistence complete. Text-only evaluator requests are supported; the web chat can also supply an optional message ID for idempotent retries.

## Customer chat and operations

- Sign in to `/ops` using the private `OPS_ACCESS_TOKEN`.
- Filter conversations by status, NDR reason and language.
- View full chat history and the per-shipment event timeline.
- Take over a conversation to pause AI replies and send operator messages.
- Create a seven-day signed customer web-chat link.
- Register TMS webhooks from the console after a tenant key has been stored.

## Polling, webhooks and reminders

Configure a scheduler to call `POST /api/jobs/tick` every five minutes with `Authorization: Bearer <CRON_SECRET>`. Each invocation:
- polls at most three pages (50 records/page) per tenant and persists a page cursor;
- accepts `ndr.created` at `/api/webhooks/tms/{tenantRef}`;
- sends at most one reminder after 30 minutes when no customer reply exists and no operator has taken over;
- records polling, webhook and reminder activity in the timeline.

QStash or another scheduler can call this endpoint. Keep worker duration within your hosting plan's limits.

## TMS routes

| Operation | Route |
|---|---|
| Tenant | `POST /v1/sandbox/tenants` |
| NDR feed / lookup | `GET /v1/ndr?status=open&page=1&per_page=50`; `GET /v1/ndr?awb=...` |
| Shipment/timeline | `GET /v1/shipments/{awb}` |
| Reattempt | `POST /v1/shipments/{awb}/reattempt` |
| Address update | `POST /v1/shipments/{awb}/address` |
| Prepaid | `POST /v1/shipments/{awb}/payment-mode` |
| RTO | `POST /v1/shipments/{awb}/rto` |
| Opt-out | `POST /v1/shipments/{awb}/opt-out` |
| Pincode | `GET /v1/pincodes/{pincode}` |
| Webhook registration | `POST /v1/webhooks` |

Authenticated calls use `Authorization: Bearer <key>`; writes use deterministic `Idempotency-Key` values. The production adapter caps requests at 25/minute/key. Ambiguous POST 5xx/network outcomes are reconciled by reading shipment state before retrying.

## Privacy and safety

- Customer names, phone numbers and addresses are AES-256-GCM encrypted before persistence.
- PII is masked before optional third-party model calls; placeholder maps remain server-side.
- Operational logs, timeline details and TMS operation summaries use redacted values.
- STOP is persisted locally before the TMS opt-out call and blocks subsequent AI replies.
- Refunds, discounts, coupons and free delivery are never promised.
- Address writes require a six-digit pincode and an explicit positive TMS serviceability response.
- Reattempt dates are today through three days ahead in IST, excluding Sundays.

## Tests and evaluation

```bash
npm run typecheck
npm test
npm run build
npm run eval -- /path/to/sample_conversations.jsonl
```

Extract `sample_conversations.jsonl` from the supplied pilot ZIP locally. The evaluator reports gold-action accuracy, per-action and per-language accuracy, address-field exact match, rescue rate and estimated cost per rescued shipment. Set the four `EVAL_*` assumptions in `.env.local`; zero defaults are placeholders, not a claim of zero production cost. The script evaluates deterministic extraction, not a live-LLM benchmark.

## Test logins

- Live app: https://acciojobproblem.vercel.app
- Operations console: `/ops`, demo token: `ADD-DEMO-OPS-TOKEN-BEFORE-SUBMITTING`
- Health: `/api/health`

The demo data is the TMS sandbox's synthetic data.

## AI usage log

| Tool | Used for |
|---|---|
| GPT | First version: scaffold, schema, TMS client, agent, console, tests and draft docs |
| Claude (Claude Code) | Code review and bug fixes (STOP handling, multi-turn replies, address parsing, lost TMS responses, no-reply handoff), UI redesign, tests, evaluation harness, documentation |
| Me | Accounts, database, deployment, scheduler setup and live testing against the TMS sandbox |

The running app uses deterministic rules (`LLM_PROVIDER=mock`), so no customer text goes to a third-party model. The optional OpenAI path receives masked text only.

## Documents

- [Discovery note](./docs/discovery.md)
- [Architecture](./ARCHITECTURE.md)
