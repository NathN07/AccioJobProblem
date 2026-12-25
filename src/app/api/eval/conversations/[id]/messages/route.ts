import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { describeError } from "@/lib/log-error";
import { getDb } from "@/db";
import {
  agentOutcomes,
  brands,
  conversations,
  messages,
  shipmentPrivateData,
  shipments,
  tenantCredentials,
  timelineEvents,
} from "@/db/schema";
import { readEnv } from "@/lib/env";
import { encryptJson, encryptText, decryptText } from "@/server/security/crypto";
import { maskPii, redactForLogs } from "@/server/agent/pii";
import { orchestrateCustomerReply } from "@/server/agent/orchestrator";
import { isAllowedReattemptDate, isStopRequest } from "@/server/agent/extractor";
import {
  alreadyRecordedMessage,
  clarificationMessage,
  landmarkCapturedMessage,
  confirmationMessage,
  noPromiseMessage,
  pincodeUnavailableMessage,
  politeClose,
  stopConfirmation,
  writebackFailureMessage,
} from "@/server/agent/messages";
import type { AgentOutcome } from "@/server/agent/outcomes";
import { createProductionTmsClient } from "@/server/tms/client";
import { executeTmsOperation } from "@/server/tms/operations";
import { isOutcomeApplied } from "@/server/tms/reconcile";
import { decryptPrivateData } from "@/server/services/conversations";
import { verifyInternalCallSignature } from "@/server/security/chat-token";

const requestSchema = z.object({
  text: z.string().trim().min(1).max(4_000),
  message_id: z.string().uuid().optional(),
});

type RouteContext = {
  params: Promise<{ id: string }>;
};

type WritableOutcome = Extract<
  AgentOutcome,
  | { action: "new_slot" }
  | { action: "corrected_address" }
  | { action: "switch_to_prepaid" }
  | { action: "rto_confirmed" }
  | { action: "opt_out" }
>;

function isWritableOutcome(outcome: AgentOutcome): outcome is WritableOutcome {
  return [
    "new_slot",
    "corrected_address",
    "switch_to_prepaid",
    "rto_confirmed",
    "opt_out",
  ].includes(outcome.action);
}

function serviceabilityFlag(payload: unknown): boolean | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;

  for (const key of ["serviceable", "is_serviceable", "available", "deliverable"]) {
    if (typeof record[key] === "boolean") return record[key] as boolean;
  }

  for (const key of ["data", "pincode", "result"]) {
    if (record[key] && typeof record[key] === "object") {
      const nested = serviceabilityFlag(record[key]);
      if (nested !== null) return nested;
    }
  }

  if (typeof record.status === "string") {
    const value = record.status.toLowerCase();
    if (["serviceable", "available", "deliverable"].includes(value)) return true;
    if (["not_serviceable", "unavailable", "undeliverable"].includes(value)) return false;
  }
  return null;
}

function safeOutcomePayload(outcome: AgentOutcome): Record<string, unknown> {
  switch (outcome.action) {
    case "new_slot":
      return { action: outcome.action, date: outcome.date, slot: outcome.slot };
    case "corrected_address":
      return { action: outcome.action, addressProvided: true, pincodeProvided: true };
    case "landmark":
      return { action: outcome.action, landmarkProvided: true };
    default:
      return { action: outcome.action };
  }
}

export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const internalCall = verifyInternalCallSignature(
    id,
    request.headers.get("x-ndr-internal-signature"),
  );
  if (!readEnv().ENABLE_EVAL_HOOKS && !internalCall) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "A non-empty text message is required." },
      { status: 400 },
    );
  }

  try {
    const db = getDb();
    const [conversation] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, id))
      .limit(1);

    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }

    // STOP must work even after a conversation is resolved or handed off.
    const stopRequested = isStopRequest(parsed.data.text);
    if (conversation.status === "opted_out" || conversation.optedOutAt) {
      return NextResponse.json({ messages: [] });
    }
    // A "yes, correct" after the write-back gets an acknowledgement, not a new action.
    if (
      !stopRequested &&
      (conversation.status === "closed" || conversation.status === "resolved")
    ) {
      const language =
        conversation.language === "unknown" ? "en" : conversation.language;
      return NextResponse.json({
        messages: [{ text: alreadyRecordedMessage(language) }],
      });
    }

    if (conversation.humanTakeoverActive && !stopRequested) {
      return NextResponse.json(
        {
          error: "This conversation is being handled by an operator.",
          messages: [],
        },
        { status: 409 },
      );
    }

    const [shipment] = await db
      .select()
      .from(shipments)
      .where(eq(shipments.id, conversation.shipmentId))
      .limit(1);

    if (!shipment) {
      return NextResponse.json({ error: "Shipment not found." }, { status: 404 });
    }

    const [brandRow] = shipment.brandId
      ? await db
          .select({ config: brands.config })
          .from(brands)
          .where(eq(brands.id, shipment.brandId))
          .limit(1)
      : [];
    const brandConfig = brandRow?.config ?? {};

    const [privateRow] = await db
      .select()
      .from(shipmentPrivateData)
      .where(eq(shipmentPrivateData.shipmentId, conversation.shipmentId))
      .limit(1);
    const [tenantCredential] = await db
      .select()
      .from(tenantCredentials)
      .where(eq(tenantCredentials.tenantRef, shipment.tmsTenantId))
      .limit(1);

    if (!tenantCredential || !privateRow) {
      return NextResponse.json(
        { error: "Conversation integration context is incomplete." },
        { status: 500 },
      );
    }

    const privateData = decryptPrivateData(privateRow);
    const apiKey = decryptText(tenantCredential.apiKeyCiphertext);
    const client = createProductionTmsClient(apiKey);

    const masked = maskPii(parsed.data.text, {
      customerName: privateData.customerName,
      phone: privateData.customerPhone,
      addressLine1: privateData.line1,
      city: privateData.city,
      pincode: privateData.pincode,
    });

    // The required eval request body has no client message ID. Use a stable
    // conversation+text key so an HTTP retry cannot create another TMS action.
    const turnKey = parsed.data.message_id
      ? parsed.data.message_id
      : createHash("sha256")
          .update(conversation.id + ":" + parsed.data.text.trim().toLocaleLowerCase())
          .digest("hex");
    const providerMessageId = "eval-" + turnKey;

    const [inbound] = await db
      .insert(messages)
      .values({
        conversationId: conversation.id,
        sender: "customer",
        bodyCiphertext: encryptText(parsed.data.text),
        bodyRedacted: masked.redactedText,
        providerMessageId,
        metadataRedacted: { source: "eval_api" },
      })
      .onConflictDoNothing({ target: messages.providerMessageId })
      .returning();

    if (!inbound) {
      const [existingInbound] = await db
        .select()
        .from(messages)
        .where(eq(messages.providerMessageId, providerMessageId))
        .limit(1);
      const [matchingReply] = existingInbound
        ? await db
            .select()
            .from(messages)
            .where(
              and(
                eq(messages.conversationId, conversation.id),
                eq(messages.sender, "assistant"),
                gt(messages.createdAt, existingInbound.createdAt),
              ),
            )
            .orderBy(messages.createdAt)
            .limit(1)
        : [];
      return NextResponse.json({
        messages: matchingReply
          ? [{ text: decryptText(matchingReply.bodyCiphertext) }]
          : [],
      });
    }

    await db.insert(timelineEvents).values({
      shipmentId: shipment.id,
      conversationId: conversation.id,
      eventType: "CUSTOMER_MESSAGE_RECEIVED",
      actor: "customer",
      detailsRedacted: { messageId: inbound.id, source: "eval_api" },
    });

    const previous = await db
      .select({ id: messages.id, body: messages.bodyCiphertext })
      .from(messages)
      .where(and(eq(messages.conversationId, conversation.id), eq(messages.sender, "customer")))
      .orderBy(messages.createdAt);

    const decision = await orchestrateCustomerReply({
      text: parsed.data.text,
      history: previous
        .filter((row) => row.id !== inbound.id)
        .map((row) => decryptText(row.body)),
      preferredLanguage: conversation.language,
      reasonCode: shipment.reasonCode,
      address: {
        line1: privateData.line1,
        city: privateData.city,
        pincode: privateData.pincode,
        landmark: privateData.landmark,
      },
      customerName: privateData.customerName,
      customerPhone: privateData.customerPhone,
    });

    let outcome: AgentOutcome = decision.outcome;
    let responseLanguage = decision.language;
    let reply = decision.reply;
    let conversationStatus:
      | "open"
      | "awaiting_customer"
      | "handed_off"
      | "resolved"
      | "closed"
      | "opted_out" =
      outcome.action === "rto_confirmed" ? "resolved" : "awaiting_customer";
    let needsHuman = false;

    const supportedLanguages = brandConfig.supportedLanguages ?? [];
    if (
      supportedLanguages.length > 0 &&
      !supportedLanguages.includes(responseLanguage)
    ) {
      responseLanguage = "en";
      outcome = { action: "redirect" };
      reply = clarificationMessage(responseLanguage);
      conversationStatus = "handed_off";
      needsHuman = true;
    }

    const actionPolicyKey: Record<string, string> = {
      new_slot: "reattempt",
      corrected_address: "address_update",
      switch_to_prepaid: "prepaid",
      rto_confirmed: "rto",
      opt_out: "opt_out",
    };
    const allowedActions = brandConfig.allowedActions ?? [];
    const policyAction = actionPolicyKey[outcome.action];
    if (
      policyAction &&
      allowedActions.length > 0 &&
      !allowedActions.includes(policyAction)
    ) {
      outcome = { action: "redirect" };
      reply = clarificationMessage(responseLanguage);
      conversationStatus = "handed_off";
      needsHuman = true;
    }

    if (
      outcome.action === "new_slot" &&
      !isAllowedReattemptDate(outcome.date)
    ) {
      outcome = { action: "unclear" };
      reply = clarificationMessage(responseLanguage);
      conversationStatus = "open";
    }

    if (outcome.action === "corrected_address") {
      if (!/^[1-9]\d{5}$/.test(outcome.pincode)) {
        outcome = { action: "unclear" };
        reply = pincodeUnavailableMessage(responseLanguage);
        conversationStatus = "handed_off";
        needsHuman = true;
      } else {
        try {
          const serviceability = await client.getPincodeServiceability(outcome.pincode);
          if (serviceabilityFlag(serviceability) !== true) {
            outcome = { action: "unclear" };
            reply = pincodeUnavailableMessage(responseLanguage);
            conversationStatus = "handed_off";
            needsHuman = true;
          }
        } catch {
          outcome = { action: "unclear" };
          reply = pincodeUnavailableMessage(responseLanguage);
          conversationStatus = "handed_off";
          needsHuman = true;
        }
      }
    }

    if (outcome.action === "landmark") {
      reply = landmarkCapturedMessage(responseLanguage);
      conversationStatus = "open";
    }

    // Off-topic messages get a redirect and the bot stays in the chat.
    // Only an explicit request for a person hands the conversation over.
    if (outcome.action === "redirect") {
      reply = clarificationMessage(responseLanguage);
    }
    if (outcome.action === "redirect" && outcome.wantsHuman) {
      conversationStatus = "handed_off";
      needsHuman = true;
    }

    // STOP is committed locally before the TMS call. This suppresses every
    // subsequent message even if the sandbox is temporarily unavailable.
    if (outcome.action === "opt_out") {
      conversationStatus = "opted_out";
      await db
        .update(conversations)
        .set({
          status: "opted_out",
          optedOutAt: new Date(),
          language: responseLanguage,
          lastMessageAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(conversations.id, conversation.id));
      reply = stopConfirmation(responseLanguage);
    }

    let writeSucceeded = true;
    if (isWritableOutcome(outcome)) {
      try {
        const base = {
          client,
          tenantId: shipment.tmsTenantId,
          shipmentId: shipment.id,
          conversationId: conversation.id,
          awb: shipment.awb,
          outcomeId: inbound.id,
          payload: outcome,
          payloadRedacted: safeOutcomePayload(outcome),
          reconcile: (current: Record<string, unknown>) => isOutcomeApplied(outcome, current),
        };

        if (outcome.action === "new_slot") {
          await executeTmsOperation({
            ...base,
            operation: "reattempt",
            send: (key) =>
              client.scheduleReattempt(
                shipment.awb,
                {
                  date: outcome.date,
                  slot: outcome.slot,
                  note: "Customer confirmed via NDR rescue.",
                },
                key,
              ),
          });
        } else if (outcome.action === "corrected_address") {
          await executeTmsOperation({
            ...base,
            operation: "address_update",
            send: (key) =>
              client.updateAddress(
                shipment.awb,
                {
                  line1: outcome.line1,
                  landmark: outcome.landmark,
                  city: outcome.city,
                  pincode: outcome.pincode,
                },
                key,
              ),
          });
          // Keep the encrypted local delivery address aligned with the TMS.
          await db
            .update(shipmentPrivateData)
            .set({
              addressLine1Ciphertext: encryptText(outcome.line1),
              addressLandmarkCiphertext: encryptText(outcome.landmark),
              addressCityCiphertext: encryptText(outcome.city),
              addressPincodeCiphertext: encryptText(outcome.pincode),
              updatedAt: new Date(),
            })
            .where(eq(shipmentPrivateData.shipmentId, shipment.id));
        } else if (outcome.action === "switch_to_prepaid") {
          await executeTmsOperation({
            ...base,
            operation: "switch_to_prepaid",
            send: (key) => client.switchToPrepaid(shipment.awb, key),
          });
        } else if (outcome.action === "rto_confirmed") {
          await executeTmsOperation({
            ...base,
            operation: "rto_confirmed",
            send: (key) => client.confirmRto(shipment.awb, outcome.reason, key),
          });
        } else if (outcome.action === "opt_out") {
          await executeTmsOperation({
            ...base,
            operation: "opt_out",
            send: (key) => client.optOut(shipment.awb, key),
          });
        }
      } catch {
        writeSucceeded = false;
        if (outcome.action !== "opt_out") {
          reply = writebackFailureMessage(responseLanguage);
          conversationStatus = "handed_off";
          needsHuman = true;
        }
        await db.insert(timelineEvents).values({
          shipmentId: shipment.id,
          conversationId: conversation.id,
          eventType: "HUMAN_TAKEOVER_REQUIRED",
          actor: "system",
          detailsRedacted: { reason: "TMS_WRITEBACK_UNCONFIRMED" },
        });
      }
    }

    if (outcome.action === "close_politely") {
      reply = politeClose(responseLanguage);
      conversationStatus = "closed";
    } else if (outcome.action === "no_promise") {
      reply = noPromiseMessage(responseLanguage);
      conversationStatus = "awaiting_customer";
    } else if (outcome.action === "unclear") {
      reply = reply || clarificationMessage(responseLanguage);
      conversationStatus = needsHuman ? "handed_off" : "awaiting_customer";
    } else if (isWritableOutcome(outcome) && writeSucceeded) {
      reply = outcome.action === "opt_out"
        ? stopConfirmation(responseLanguage)
        : confirmationMessage(outcome, responseLanguage);
      if (outcome.action !== "opt_out") conversationStatus = "resolved";
      if (outcome.action === "switch_to_prepaid") {
        // Give the customer the payment link the TMS generated. The switch has
        // already succeeded, so a failed lookup only omits the link.
        const link = await client
          .getShipment(shipment.awb)
          .then((current) => current.payment_link)
          .catch(() => null);
        if (typeof link === "string" && link.startsWith("https://")) reply += "\n" + link;
      }
    }

    if (outcome.action === "opt_out") {
      conversationStatus = "opted_out";
    }

    const now = new Date();
    await db.insert(agentOutcomes).values({
      conversationId: conversation.id,
      action: outcome.action,
      payloadCiphertext: encryptJson(outcome),
      payloadRedacted: safeOutcomePayload(outcome),
      confidence: outcome.action === "unclear" ? "0.5000" : "0.9500",
      customerConfirmedAt:
        writeSucceeded && isWritableOutcome(outcome) ? now : null,
    });

    await db.insert(messages).values({
      conversationId: conversation.id,
      sender: "assistant",
      bodyCiphertext: encryptText(reply),
      bodyRedacted: redactForLogs(reply),
      metadataRedacted: {
        outcome: outcome.action,
        language: responseLanguage,
        writeSucceeded,
      },
    });

    await db.insert(timelineEvents).values({
      shipmentId: shipment.id,
      conversationId: conversation.id,
      eventType: "AGENT_OUTCOME_EXTRACTED",
      actor: "agent",
      detailsRedacted: {
        action: outcome.action,
        language: responseLanguage,
      },
    });
    await db.insert(timelineEvents).values({
      shipmentId: shipment.id,
      conversationId: conversation.id,
      eventType: "AGENT_REPLY_SENT",
      actor: "agent",
      detailsRedacted: {
        language: responseLanguage,
        outcome: outcome.action,
      },
    });

    await db
      .update(conversations)
      .set({
        status: conversationStatus,
        humanTakeoverActive: needsHuman,
        humanTakeoverBy: needsHuman ? "customer_request_or_system" : null,
        language: responseLanguage,
        lastMessageAt: now,
        resolvedAt:
          conversationStatus === "resolved" || conversationStatus === "closed"
            ? now
            : null,
        updatedAt: now,
      })
      .where(eq(conversations.id, conversation.id));

    return NextResponse.json({ messages: [{ text: reply }] });
  } catch (error) {
    console.error("eval.message failed:", describeError(error));
    // Avoid leaking raw customer text, API keys, or upstream response bodies.
    return NextResponse.json(
      { error: "Unable to process this customer reply." },
      { status: 500 },
    );
  }
}
