# Dellivery NDR Rescue

A multilingual, privacy-first NDR rescue workflow for the India AI Open Round 2 solo hackathon.

The application is built around this flow:

TMS NDR feed → agent orchestrator → WhatsApp-style web chat → TMS write-back → operations console

## Current status

| Milestone | Status |
|---|---|
| M1 — scaffold, database schema and discovery | Complete on feat/dellivery-ndr-rescue |
| M2 — resilient TMS client and tests | Planned |
| M3 — multilingual agent, safety and evaluation APIs | Planned |
| M4 — customer chat and operations console | Planned |
| M5 — evaluation harness, complete docs and deployment | Planned |

## Stack

- Next.js 16.5.2 and TypeScript
- PostgreSQL (Supabase-compatible) and Drizzle ORM
- Zod for runtime environment validation
- Tailwind CSS for the application shell
- Vitest for unit tests

## Local setup

**Prerequisites:** Node.js 22.13 or newer, npm, and a PostgreSQL database.

1. Copy the example environment file:

   ```bash
   cp .env.example .env.local
   ```

2. Set DATABASE_URL in .env.local. Keep all real secrets local; never commit them.

3. Install dependencies:

   ```bash
   npm install
   ```

4. Generate and apply the initial database migration:

   ```bash
   npm run db:generate
   npm run db:migrate
   ```

5. Start the development server:

   ```bash
   npm run dev
   ```

The app is served at http://localhost:3000; GET /api/health provides a basic health response.

## Environment variables

See .env.example. Eval hooks are disabled by default. TMS credentials are supplied per evaluation request and must not be written to logs or persisted as plaintext.

## Privacy and safety notes

- Customer identifiers and address fields have dedicated ciphertext columns.
- Operational timelines and log/display fields are named Redacted and must contain no raw phone numbers, names, email addresses or full addresses.
- The application must encrypt sensitive data before database insertion. The schema does not itself perform encryption.
- The agent must never promise refunds, discounts or free delivery.
- STOP must immediately opt the customer out and prevent further messages.

## Test logins

Not available in M1. Authentication and operator roles are scheduled for a later milestone. No demo credentials are hard-coded.

## AI usage log

| Area | M1 usage |
|---|---|
| Discovery synthesis | AI assistance used to organize the supplied brief and transcript into a bounded discovery note; dataset counts were computed from the supplied JSONL files. |
| Code scaffold | AI assistance used to draft the initial TypeScript, Drizzle schema, tests and configuration; code review and runtime validation remain part of the milestone checklist. |
| Runtime inference | No customer-facing LLM calls are implemented in M1. The configured provider default is mock. |
| Customer data | Raw pilot records are not copied into this repository. Future model prompts must receive redacted data only. |

## Project documents

- Discovery note: docs/discovery.md
- Architecture and trade-offs: ARCHITECTURE.md — delivered in M5
