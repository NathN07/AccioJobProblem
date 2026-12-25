# Dellivery NDR Rescue — discovery note

**Source:** Dellivery pilot pack v1.1: client brief, kick-off transcript, 2,000 seeded NDR events and 300 labelled conversations.

## Problem and current workflow

About **18% of cash-on-delivery shipments fail on the first attempt** and create a non-delivery report (NDR). Dellivery's 40-person NDR desk in Gurugram currently calls customers from a spreadsheet and reaches about **35%** of them, often after the courier has marked a shipment for return. Each return-to-origin (RTO) costs the brand approximately **₹150–₹200** in two-way freight.

The pilot aims to contact every NDR customer within 30 minutes, in the customer's language; resolve fixable issues; write the outcome into the TMS; and let the operations desk see or take over conversations.

## Users

| User | Need |
|---|---|
| Recipient / customer | Understand the failed delivery and choose a practical next step in a familiar language. |
| NDR desk operator | Monitor cases, intervene when needed and avoid repeated calls/messages. |
| Operations lead | Track rescue, RTO reduction, resolution time and cost. |
| TMS team | Receive accurate, non-duplicated actions for the courier's next run. |
| Brand stakeholder | Protect trust; do not make unauthorized commercial promises. |

## Success measures

| Measure | Client baseline / target | Pilot definition |
|---|---:|---|
| First-attempt NDR rate | About 18% | Context metric. |
| Manual contact reach | About 35% | Current desk reach. |
| Pilot-brand RTO rate | 31% to below 24% in 4 weeks | RTO shipments / eligible pilot shipments, with cohort and dates reported. |
| Re-attempt success | Above 70% | Successful deliveries / scheduled re-attempts. |
| Median time to resolve | Under 2 hours | NDR receipt to terminal customer/TMS outcome. |
| First outreach latency | Within 30 minutes | Failed attempt timestamp to first outreach. |
| Cost per rescued shipment | ₹10 finance discussion threshold | Incremental workflow cost / rescued shipments; report model, messaging and infrastructure separately. |

The 300-conversation evaluation set covers **English 94, Hindi 69, Hinglish 88 and Tamil 49**. Gold labels are reattempt (97), address_update (55), prepaid (31), rto (26), no_reply (21), close_politely (20), redirect (18), no_promise (17) and opt_out (15). Preserve all nine labels in evaluation.

The 2,000 seeded NDR events use five reason codes: CUSTOMER_NOT_REACHABLE (757), ADDRESS_ISSUE (462), FUTURE_DELIVERY_REQUESTED (270), CUSTOMER_REFUSED (266) and COD_NOT_READY (245).

## Scope

**In scope:** polling and webhooks; reason-specific chat; English, Hindi, Hinglish and Tamil; delivery-slot, address, landmark, prepaid and RTO outcomes; six-digit pincode validation and serviceability; customer confirmation; one reminder maximum; STOP opt-out; TMS write-back; shipment timeline; shipment filters, KPIs and human takeover.

**Out of scope:** autonomous refunds, discounts or free-delivery offers; repeated reminders; changes beyond TMS-approved actions; replacing courier dispatch; and claiming live WhatsApp delivery without an approved provider. Initial customer messaging is a WhatsApp-style web chat.

## Risks and operating constraints

- **TMS reliability:** the NDR feed is paginated at 50 records/page; webhooks may drop events, so polling remains necessary. The limit is 30 requests/minute/key; 429s include Retry-After; intermittent 500s occur. Use a shared per-key limiter below the ceiling, bounded backoff and complete pagination.
- **Duplicate delivery actions:** writes accept Idempotency-Key. Persist each intended action before sending. After a POST timeout or 5xx, read the shipment and timeline before retrying the same key.
- **Address quality:** capture house details, landmark and pincode; check serviceability with GET /v1/pincodes/{pincode} before address write-back.
- **Consent and safety:** STOP must call POST /v1/shipments/{awb}/opt-out and block further outreach. Send one reminder maximum, then hand the case to operations. End abusive or firm-refusal conversations politely.
- **Privacy and brand trust:** names, phone numbers, emails and full addresses must not enter third-party AI prompts or routine logs; encrypt sensitive values at rest. Never promise refunds, discounts or free delivery.
- **Scheduling:** reattempt dates are today through three days ahead in IST, excluding Sundays; supported slots are morning, afternoon and evening.

## What the kick-off call changed

| Heard on the call | Decision |
|---|---|
| A vendor's retry double-booked a courier | Every write has an idempotency key; after a lost response the shipment is read before retrying |
| The webhook drops events | Poll every 5 minutes; webhooks only speed things up |
| North replies in Hinglish, Tamil Nadu in Tamil, older customers in Hindi script | Four reply styles, detected from the customer's own message |
| Customers get abusive | Close politely, no argument, no write-back |
| "I never ordered this" | If they insist, mark RTO; do not argue |
| Pincodes are often wrong | Ask again for 6 digits, then check serviceability before writing |
| A 10% discount offer got billed back | Replies are fixed templates, so the bot cannot invent an offer |
| One reminder, then the team | Reminder after 30 minutes; after another hour of silence, hand to ops |
| Finance asks above ₹10 per rescue | Rule-based agent, no model cost; assumptions in the README |

## Scoping trade-offs

- **Rules before an LLM:** predictable, free and no customer text leaves the system. The cost is weaker handling of unusual phrasing, which gets a clarifying question.
- **Web chat instead of WhatsApp:** no approved provider within five days.
- **No voice calls:** reliable chat and write-back matter more for the pilot.

## Week 1 measures

Reach within 30 minutes; reply rate; share resolved without a human; share of replies the agent could not understand (reviewed daily to add phrases); write-back failures; wrong-outcome complaints; STOP rate.
