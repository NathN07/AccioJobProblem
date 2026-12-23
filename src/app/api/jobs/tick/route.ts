import { timingSafeEqual } from "node:crypto";
import { and, eq, lte } from "drizzle-orm";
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

  // Keep every invocation bounded: at most 3 x 50 NDRs per tenant.
  for (const tenant of tenants) {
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

        for (const ndr of page.items) {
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

  return NextResponse.json({
    ok: true,
    tenants: tenants.length,
    polledNdrs,
    remindersSent,
    tenantErrors,
    ranAt: startedAt.toISOString(),
  });
}
