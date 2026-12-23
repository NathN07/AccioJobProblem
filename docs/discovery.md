# Dellivery NDR Rescue — discovery note

**Source:** Dellivery pilot pack v1.1 (client brief, kick-off transcript, 2,000 seeded NDR events, 300 labelled conversations).  
**Purpose:** Define the pilot problem, users, measurable outcomes, scope and delivery risks.

## Problem and current workflow

Dellivery reports that about **18% of cash-on-delivery shipments fail on the first attempt** and create a non-delivery report (NDR). The 40-person NDR desk in Gurugram currently works from a spreadsheet and calls customers manually. The desk reaches about **35%** of customers, often only after a shipment has already been marked for return. Each return-to-origin (RTO) costs the brand approximately **₹150–₹200** in two-way freight.

The pilot should contact every NDR customer within 30 minutes of the failed attempt, in the customer's language, resolve issues that can be fixed, write the agreed outcome into the TMS, and give operations a complete view with the ability to take over.

## Users and jobs to be done

| User | Need |
|---|---|
| Recipient / customer | Understand why delivery failed and choose a practical next step in a familiar language. |
| NDR desk operator | See every shipment and conversation, intervene when needed, and avoid repeated calls or messages. |
| Operations lead | Monitor rescue performance, resolution time, RTO reduction and cost per rescued shipment. |
| TMS / integration team | Receive accurate, non-duplicated actions that the courier app can use on the next run. |
| Brand stakeholder | Protect customer trust; do not make unauthorized refund, discount or free-delivery promises. |

## Pilot baseline and success measures

| Measure | Baseline / target from client | Definition for the pilot |
|---|---:|---|
| First-attempt NDR rate | About 18% | Context metric; not a pilot outcome on its own. |
| Manual contact reach | About 35% | Current desk reach before automation. |
| Pilot-brand RTO rate | 31% baseline; below 24% in 4 weeks | RTO shipments divided by eligible pilot shipments, with cohort and date window reported. |
| Re-attempt success | Above 70% | Successful deliveries divided by re-attempts scheduled by the rescue workflow. |
| Median time to resolve | Under 2 hours | Median from NDR event receipt to a terminal customer/TMS outcome. |
| First outreach latency | Within 30 minutes | Time from failed attempt timestamp to first outreach. |
| Cost per rescued shipment | Finance discussion threshold: ₹10 | Incremental workflow cost divided by rescued shipments; report model, messaging and infrastructure components separately. |

The supplied evaluation set contains **300 conversations**: 94 English, 69 Hindi, 88 Hinglish and 49 Tamil. Its gold labels are reattempt (97), address_update (55), prepaid (31), rto (26), no_reply (21), close_politely (20), redirect (18), no_promise (17) and opt_out (15). These labels must remain visible in evaluation even when the product maps them to a smaller set of canonical workflow outcomes.

The supplied 2,000-event NDR dataset contains five reason codes: CUSTOMER_NOT_REACHABLE (757), ADDRESS_ISSUE (462), FUTURE_DELIVERY_REQUESTED (270), CUSTOMER_REFUSED (266) and COD_NOT_READY (245).

## Scope

**In scope:** ingest NDRs through polling and webhooks; initiate a contextual chat; support English, Hindi, Hinglish and Tamil; extract a new delivery slot, corrected address, landmark, prepaid request or RTO confirmation; validate six-digit pincodes and check serviceability; confirm captured outcomes; send at most one reminder; support STOP opt-out; write outcomes to the TMS; maintain a per-shipment event timeline; provide shipment filters, KPIs and human takeover.

**Out of scope for this pilot:** autonomous refunds, discounts or free-delivery offers; repeated reminder campaigns; changing shipment/product/payment terms beyond the TMS-approved actions; replacing the courier dispatch system; and a claim of live WhatsApp delivery unless an approved WhatsApp provider and credentials are supplied. The initial customer experience is a WhatsApp-style web chat.

## Operating constraints and risks

- **TMS reliability:** the NDR feed is paginated at 50 records per page; webhook events can be dropped, so polling is also required. The sandbox limit is 30 requests/minute/key and it can return intermittent 500s. Keep a shared per-key limiter below the ceiling, use bounded backoff with jitter, and reconcile writes after ambiguous timeouts.
- **Duplicate delivery actions:** TMS supports Idempotency-Key deduplication. Persist an operation key before sending and reconcile shipment state before retrying an uncertain write.
- **Address quality:** wrong/incomplete addresses need house details, landmark and pincode. The transcript identifies a pincode serviceability endpoint; exact request/response schemas must be verified against the sandbox docs before implementation.
- **Customer safety and consent:** a case-insensitive STOP command must invoke the TMS opt-out flow and suppress all future outreach. Send one reminder at most, then hand the case to operations.
- **Privacy:** names, phone numbers, emails and full addresses must not enter third-party AI prompts or routine logs. Encrypt sensitive values at rest and keep redacted operational/event payloads.
- **Brand trust:** never promise refunds, discounts or free delivery. End abusive or firm-refusal conversations politely and route ambiguous cases to a human.
- **Scheduling:** re-attempt slots are limited to today through three days ahead, excluding Sundays; supported slots are morning, afternoon and evening.

**Open integration item:** the pack identifies tenant creation at POST /v1/sandbox/tenants and the sandbox base URL, but the detailed sandbox route schemas were not retrievable during M1. M2 must verify the exact NDR, write-back, pincode, opt-out and reconciliation contracts from the sandbox documentation before live calls are implemented.
