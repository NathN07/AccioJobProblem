import { asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  brands,
  conversations,
  messages,
  shipments,
  timelineEvents,
} from "@/db/schema";
import { isOpsAuthenticated } from "@/server/auth/ops";
import { decryptText } from "@/server/security/crypto";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  if (!(await isOpsAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const [row] = await db
    .select({
      conversation: conversations,
      shipment: shipments,
      brand: brands.name,
    })
    .from(conversations)
    .innerJoin(shipments, eq(conversations.shipmentId, shipments.id))
    .leftJoin(brands, eq(shipments.brandId, brands.id))
    .where(eq(conversations.id, id))
    .limit(1);

  if (!row) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const messageRows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));

  const events = await db
    .select()
    .from(timelineEvents)
    .where(eq(timelineEvents.conversationId, id))
    .orderBy(asc(timelineEvents.occurredAt));

  return NextResponse.json({
    conversation: row.conversation,
    shipment: row.shipment,
    brand: row.brand,
    messages: messageRows.map((message) => ({
      id: message.id,
      sender: message.sender,
      text: decryptText(message.bodyCiphertext),
      redactedText: message.bodyRedacted,
      createdAt: message.createdAt,
    })),
    timeline: events,
  });
}
