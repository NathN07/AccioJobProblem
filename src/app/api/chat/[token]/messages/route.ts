import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  conversations,
  messages,
  shipmentPrivateData,
  shipments,
  timelineEvents,
} from "@/db/schema";
import { encryptText } from "@/server/security/crypto";
import { maskPii } from "@/server/agent/pii";
import { isStopRequest } from "@/server/agent/extractor";
import { decryptPrivateData } from "@/server/services/conversations";
import {
  createInternalCallSignature,
  verifyChatToken,
} from "@/server/security/chat-token";
import { POST as processEvalMessage } from "@/app/api/eval/conversations/[id]/messages/route";

const schema = z.object({
  text: z.string().trim().min(1).max(4_000),
  message_id: z.string().uuid().optional(),
});

type Context = { params: Promise<{ token: string }> };

export async function POST(request: Request, context: Context) {
  const { token } = await context.params;
  const conversationId = verifyChatToken(token);
  if (!conversationId) {
    return NextResponse.json(
      { error: "This chat link is invalid or expired." },
      { status: 404 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "A non-empty message is required." },
      { status: 400 },
    );
  }

  const db = getDb();
  const [conversation] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1);

  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  if (conversation.humanTakeoverActive && !isStopRequest(parsed.data.text)) {
    const [shipment] = await db
      .select()
      .from(shipments)
      .where(eq(shipments.id, conversation.shipmentId))
      .limit(1);
    const [privateRow] = await db
      .select()
      .from(shipmentPrivateData)
      .where(eq(shipmentPrivateData.shipmentId, conversation.shipmentId))
      .limit(1);

    const privateData = privateRow ? decryptPrivateData(privateRow) : null;
    const masked = maskPii(parsed.data.text, {
      customerName: privateData?.customerName,
      phone: privateData?.customerPhone,
      addressLine1: privateData?.line1,
      city: privateData?.city,
      pincode: privateData?.pincode,
    });
    const providerMessageId = "webchat-" + (parsed.data.message_id ?? "missing-id");

    const [message] = await db
      .insert(messages)
      .values({
        conversationId,
        sender: "customer",
        bodyCiphertext: encryptText(parsed.data.text),
        bodyRedacted: masked.redactedText,
        providerMessageId,
        metadataRedacted: { source: "web_chat_human_takeover" },
      })
      .onConflictDoNothing({ target: messages.providerMessageId })
      .returning();

    if (message && shipment) {
      await db.insert(timelineEvents).values({
        shipmentId: shipment.id,
        conversationId,
        eventType: "CUSTOMER_MESSAGE_RECEIVED",
        actor: "customer",
        detailsRedacted: { messageId: message.id, source: "web_chat" },
      });
      await db
        .update(conversations)
        .set({ lastMessageAt: new Date(), updatedAt: new Date() })
        .where(eq(conversations.id, conversationId));
    }

    return NextResponse.json({ messages: [] });
  }

  const internalRequest = new Request(
    "http://internal/api/eval/conversations/" +
      conversationId +
      "/messages",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-ndr-internal-signature":
          createInternalCallSignature(conversationId),
      },
      body: JSON.stringify({
        text: parsed.data.text,
        message_id: parsed.data.message_id,
      }),
    },
  );

  return processEvalMessage(internalRequest, {
    params: Promise.resolve({ id: conversationId }),
  });
}
