import { timingSafeEqual } from "node:crypto";
import { and, eq, inArray, isNotNull, lte, notExists } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  conversations,
  messages,
  scheduledJobs,
  shipments,
  tenantCredentials,
  timelineEvents,
  tmsPollCursors,
} from "@/db/schema";
import { decryptText, encryptText } from "@/server/security/crypto";
import { readEnv } from "@/lib/env";
import { createProductionTmsClient } from "@/server/tms/client";
import { createConversationFromNdr } from "@/server/services/conversations";
import { reminderMessage, type Language } from "@/server/agent/messages";
import { redactForLogs } from "@/server/agent/pii";

function isAuthorized(request: Request): boolean {
  const secret = readEnv().CRON_SECRET;
  if (!secret) return false;

  const supplied = request.headers.get("authorization") ?? "";
  const expected = "Bearer " + secret;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const db = getDb();
  const startedAt = new Date();
  const tenants = await db.select().from(tenantCredentials);
  let polledNdrs = 0;
  let remindersSent = 0;
  let tenantErrors = 0;

  const dueJobs = await db
    .select()
    .from(scheduledJobs)
    .where(
      and(
        eq(scheduledJobs.status, "pending"),
        lte(scheduledJobs.runAt, new Date()),
      ),
    )
    .limit(100);

  for (const job of dueJobs) {
    // Conditional update is the job claim: two overlapping workers cannot
    // both process the same pending reminder.
    const [claimed] = await db
      .update(scheduledJobs)
      .set({
        status: "processing",
        attemptCount: job.attemptCount + 1,
        lockedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(scheduledJobs.id, job.id),
          eq(scheduledJobs.status, "pending"),
        ),
      )
      .returning();

    if (!claimed) continue;

    try {
      if (job.jobType !== "ndr_reminder") {
        await db
          .update(scheduledJobs)
          .set({ status: "cancelled", updatedAt: new Date() })
          .where(eq(scheduledJobs.id, job.id));
        continue;
      }

      const conversationId = String(
        (job.payloadRedacted as Record<string, unknown>).conversationId ?? "",
      );
      const [conversation] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.id, conversationId))
        .limit(1);

      if (
        !conversation ||
        conversation.reminderSentAt ||
        conversation.humanTakeoverActive ||
        !["open", "awaiting_customer"].includes(conversation.status)
      ) {
        await db
          .update(scheduledJobs)
          .set({ status: "cancelled", updatedAt: new Date() })
          .where(eq(scheduledJobs.id, job.id));
        continue;
      }

      const [customerReply] = await db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, conversationId),
            eq(messages.sender, "customer"),
          ),
        )
        .limit(1);

      if (customerReply) {
        await db
          .update(scheduledJobs)
          .set({ status: "cancelled", updatedAt: new Date() })
          .where(eq(scheduledJobs.id, job.id));
        continue;
      }

      const language: Language =
        conversation.language === "unknown"
          ? "en"
          : conversation.language;
      const text = reminderMessage(language);

      const [shipment] = await db
        .select()
        .from(shipments)
        .where(eq(shipments.id, conversation.shipmentId))
        .limit(1);

      if (!shipment) {
        await db
          .update(scheduledJobs)
          .set({ status: "cancelled", updatedAt: new Date() })
          .where(eq(scheduledJobs.id, job.id));
        continue;
      }

      await db.insert(messages).values({
        conversationId,
        sender: "assistant",
        bodyCiphertext: encryptText(text),
        bodyRedacted: redactForLogs(text),
        metadataRedacted: { kind: "single_reminder" },
      });

      await db.insert(timelineEvents).values({
        shipmentId: shipment.id,
        conversationId,
        eventType: "REMINDER_SENT",
        actor: "scheduler",
        detailsRedacted: { reminderNumber: 1, channel: "web_chat" },
      });

      const sentAt = new Date();
      await db
        .update(conversations)
        .set({
          reminderSentAt: sentAt,
          lastMessageAt: sentAt,
          updatedAt: sentAt,
        })
        .where(eq(conversations.id, conversationId));

      await db
        .update(scheduledJobs)
        .set({ status: "succeeded", updatedAt: sentAt })
        .where(eq(scheduledJobs.id, job.id));

      remindersSent += 1;
    } catch {
      const retryable = job.attemptCount + 1 < 3;
      await db
        .update(scheduledJobs)
        .set({
          status: retryable ? "pending" : "failed",
          runAt: retryable
            ? new Date(Date.now() + 5 * 60 * 1_000)
            : job.runAt,
          lastErrorRedacted: "JOB_PROCESSING_FAILED",
          lockedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(scheduledJobs.id, job.id));
    }
  }

  // One reminder only: if the customer is still silent an hour later, the case
  // goes to the NDR team. The customer can still reply afterwards.
  const silent = await db
    .update(conversations)
    .set({ status: "handed_off", updatedAt: new Date() })
    .where(
      and(
        inArray(conversations.status, ["open", "awaiting_customer"]),
        isNotNull(conversations.reminderSentAt),
        lte(conversations.reminderSentAt, new Date(Date.now() - 60 * 60 * 1_000)),
        notExists(
          db
            .select({ id: messages.id })
            .from(messages)
            .where(
              and(
                eq(messages.conversationId, conversations.id),
                eq(messages.sender, "customer"),
              ),
            ),
        ),
      ),
    )
    .returning({ id: conversations.id, shipmentId: conversations.shipmentId });

  if (silent.length) {
    await db.insert(timelineEvents).values(
      silent.map((row) => ({
        shipmentId: row.shipmentId,
        conversationId: row.id,
        eventType: "HUMAN_TAKEOVER_REQUIRED",
        actor: "scheduler",
        detailsRedacted: { reason: "NO_REPLY_AFTER_REMINDER" },
      })),
    );
  }

  // Reminders run first (above). Polling gets a time budget so the request
  // finishes well inside serverless and scheduler timeouts.
  const deadline = Date.now() + 20_000;
  for (const tenant of tenants) {
    if (Date.now() >= deadline) break;
    try {
      const apiKey = decryptText(tenant.apiKeyCiphertext);
      const client = createProductionTmsClient(apiKey);

      await db
        .insert(tmsPollCursors)
        .values({
          tenantRef: tenant.tenantRef,
          status: "open",
          nextPage: 1,
        })
        .onConflictDoNothing();

      const [cursor] = await db
        .select()
        .from(tmsPollCursors)
        .where(eq(tmsPollCursors.tenantRef, tenant.tenantRef))
        .limit(1);

      let pageNumber = cursor?.nextPage ?? 1;
      for (let batch = 0; batch < 3; batch += 1) {
        const page = await client.listNdrsPage("open", pageNumber);

        const known = page.items.length
          ? await db
              .select({ ndrId: shipments.tmsNdrId })
              .from(shipments)
              .where(
                and(
                  eq(shipments.tmsTenantId, tenant.tenantRef),
                  inArray(shipments.tmsNdrId, page.items.map((item) => item.ndr_id)),
                ),
              )
          : [];
        const knownIds = new Set(known.map((row) => row.ndrId));
        const fresh = page.items.filter((item) => !knownIds.has(item.ndr_id));
        let finished = true;

        for (const ndr of fresh) {
          if (Date.now() >= deadline) {
            finished = false;
            break;
          }
          const created = await createConversationFromNdr(ndr, apiKey);
          await db.insert(timelineEvents).values({
            shipmentId: created.shipmentId,
            conversationId: created.conversationId,
            eventType: "TMS_POLL_SEEN",
            actor: "poller",
            detailsRedacted: {
              ndrId: ndr.ndr_id,
              awb: ndr.awb,
              reasonCode: ndr.reason_code,
            },
          });
          polledNdrs += 1;
        }

        // Stay on this page until every new NDR on it has been handled.
        if (!finished) break;

        if (page.nextPage === null) {
          pageNumber = 1;
          break;
        }
        pageNumber = page.nextPage;
      }

      await db
        .update(tmsPollCursors)
        .set({
          nextPage: pageNumber,
          lastPolledAt: startedAt,
          updatedAt: new Date(),
        })
        .where(eq(tmsPollCursors.tenantRef, tenant.tenantRef));
    } catch {
      tenantErrors += 1;
    }
  }

  return NextResponse.json({
    ok: true,
    tenants: tenants.length,
    polledNdrs,
    remindersSent,
    handedOffNoReply: silent.length,
    tenantErrors,
    ranAt: startedAt.toISOString(),
  });
}
