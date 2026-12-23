import { createHash } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  brands,
  conversations,
  messages,
  scheduledJobs,
  shipmentPrivateData,
  shipments,
  tenantCredentials,
  timelineEvents,
} from "@/db/schema";
import { encryptText, decryptText } from "@/server/security/crypto";
import { redactForLogs } from "@/server/agent/pii";
import { detectLanguage } from "@/server/agent/language";
import { openingMessage } from "@/server/agent/messages";
import type { NdrEvent } from "@/server/tms/types";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80) || "unknown-brand";
}

function nullableEncrypted(value?: string | null): string | null {
  return value ? encryptText(value) : null;
}

export function tenantReference(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex").slice(0, 32);
}

export async function createConversationFromNdr(
  ndr: NdrEvent,
  apiKey: string,
): Promise<{ conversationId: string; shipmentId: string; openingText: string }> {
  const db = getDb();
  const now = new Date();
  const tenantId = tenantReference(apiKey);

  // The eval message endpoint does not receive the TMS key again. Persist it
  // only as application-encrypted ciphertext, indexed by a one-way tenant ref.
  await db
    .insert(tenantCredentials)
    .values({
      tenantRef: tenantId,
      apiKeyCiphertext: encryptText(apiKey),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: tenantCredentials.tenantRef,
      set: {
        apiKeyCiphertext: encryptText(apiKey),
        updatedAt: now,
      },
    });

  const brandName = ndr.brand ?? "Unknown brand";
  const brandSlug = slugify(brandName);
  const [brand] = await db
    .insert(brands)
    .values({ slug: brandSlug, name: brandName })
    .onConflictDoUpdate({
      target: brands.slug,
      set: { name: brandName, updatedAt: now },
    })
    .returning();

  const attemptedAt = ndr.attempted_at ? new Date(ndr.attempted_at) : null;
  const [shipment] = await db
    .insert(shipments)
    .values({
      tmsTenantId: tenantId,
      tmsNdrId: ndr.ndr_id,
      awb: ndr.awb,
      brandId: brand.id,
      reasonCode: ndr.reason_code,
      courierRemarkRedacted: redactForLogs(ndr.courier_remark ?? "", {
        customerName: ndr.customer?.name,
        phone: ndr.customer?.phone,
        addressLine1: ndr.address?.line1,
        city: ndr.address?.city,
        pincode: ndr.address?.pincode,
      }),
      attemptNo: ndr.attempt_no ?? null,
      attemptedAt:
        attemptedAt && !Number.isNaN(attemptedAt.getTime()) ? attemptedAt : null,
      paymentMode: ndr.payment_mode ?? null,
      codAmount:
        ndr.cod_amount === undefined ? null : String(ndr.cod_amount),
      itemsRedacted: (ndr.items ?? []).map((item) => ({
        sku: item.sku,
        qty: item.qty,
      })),
      sourcePayloadRedacted: {
        ndr_id: ndr.ndr_id,
        awb: ndr.awb,
        brand: brandName,
        reason_code: ndr.reason_code,
        attempt_no: ndr.attempt_no ?? null,
        attempted_at: ndr.attempted_at ?? null,
        payment_mode: ndr.payment_mode ?? null,
      },
      lastSyncedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [shipments.tmsTenantId, shipments.tmsNdrId],
      set: {
        reasonCode: ndr.reason_code,
        lastSyncedAt: now,
        updatedAt: now,
      },
    })
    .returning();

  const customer = ndr.customer ?? {};
  const address = ndr.address ?? {};
  await db
    .insert(shipmentPrivateData)
    .values({
      shipmentId: shipment.id,
      customerNameCiphertext: nullableEncrypted(customer.name),
      customerPhoneCiphertext: nullableEncrypted(customer.phone),
      preferredLanguage: customer.preferred_language ?? null,
      addressLine1Ciphertext: nullableEncrypted(address.line1),
      addressCityCiphertext: nullableEncrypted(address.city),
      addressLandmarkCiphertext: nullableEncrypted(address.landmark),
      addressPincodeCiphertext: nullableEncrypted(address.pincode),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: shipmentPrivateData.shipmentId,
      set: {
        customerNameCiphertext: nullableEncrypted(customer.name),
        customerPhoneCiphertext: nullableEncrypted(customer.phone),
        preferredLanguage: customer.preferred_language ?? null,
        addressLine1Ciphertext: nullableEncrypted(address.line1),
        addressCityCiphertext: nullableEncrypted(address.city),
        addressLandmarkCiphertext: nullableEncrypted(address.landmark),
        addressPincodeCiphertext: nullableEncrypted(address.pincode),
        updatedAt: now,
      },
    });

  const language = detectLanguage("", customer.preferred_language);
  const [conversation] = await db
    .insert(conversations)
    .values({
      shipmentId: shipment.id,
      tmsNdrId: ndr.ndr_id,
      status: "open",
      language,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [conversations.shipmentId, conversations.tmsNdrId],
      set: { updatedAt: now },
    })
    .returning();

  const [existingAssistantMessage] = await db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.conversationId, conversation.id),
        eq(messages.sender, "assistant"),
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(1);

  if (existingAssistantMessage) {
    return {
      conversationId: conversation.id,
      shipmentId: shipment.id,
      openingText: decryptText(existingAssistantMessage.bodyCiphertext),
    };
  }

  const openingText = openingMessage(ndr.reason_code, language);
  await db.insert(messages).values({
    conversationId: conversation.id,
    sender: "assistant",
    bodyCiphertext: encryptText(openingText),
    bodyRedacted: redactForLogs(openingText),
    metadataRedacted: { kind: "initial_outreach" },
  });

  await db.insert(timelineEvents).values({
    shipmentId: shipment.id,
    conversationId: conversation.id,
    eventType: "NDR_RECEIVED",
    actor: "tms",
    detailsRedacted: {
      ndrId: ndr.ndr_id,
      awb: ndr.awb,
      reasonCode: ndr.reason_code,
    },
  });

  await db.insert(timelineEvents).values({
    shipmentId: shipment.id,
    conversationId: conversation.id,
    eventType: "OUTREACH_CREATED",
    actor: "agent",
    detailsRedacted: { language, channel: "web_chat" },
  });

  if (brand.config.reminderEnabled !== false) {
    await db
      .insert(scheduledJobs)
      .values({
        jobType: "ndr_reminder",
        dedupeKey: "reminder:" + conversation.id,
        payloadRedacted: { conversationId: conversation.id },
        runAt: new Date(now.getTime() + 30 * 60 * 1_000),
      })
      .onConflictDoNothing();
  }

  return { conversationId: conversation.id, shipmentId: shipment.id, openingText };
}

export function decryptPrivateData(row: {
  customerNameCiphertext?: string | null;
  customerPhoneCiphertext?: string | null;
  addressLine1Ciphertext?: string | null;
  addressCityCiphertext?: string | null;
  addressPincodeCiphertext?: string | null;
  addressLandmarkCiphertext?: string | null;
}) {
  return {
    customerName: row.customerNameCiphertext
      ? decryptText(row.customerNameCiphertext)
      : null,
    customerPhone: row.customerPhoneCiphertext
      ? decryptText(row.customerPhoneCiphertext)
      : null,
    line1: row.addressLine1Ciphertext
      ? decryptText(row.addressLine1Ciphertext)
      : null,
    city: row.addressCityCiphertext
      ? decryptText(row.addressCityCiphertext)
      : null,
    pincode: row.addressPincodeCiphertext
      ? decryptText(row.addressPincodeCiphertext)
      : null,
    landmark: row.addressLandmarkCiphertext
      ? decryptText(row.addressLandmarkCiphertext)
      : null,
  };
}
