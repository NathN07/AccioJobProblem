import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  conversations,
  messages,
  timelineEvents,
} from "@/db/schema";
import { isOpsAuthenticated } from "@/server/auth/ops";
import { encryptText } from "@/server/security/crypto";
import { redactForLogs } from "@/server/agent/pii";

const schema = z.object({
  text: z.string().trim().min(1).max(4_000),
  operator: z.string().trim().min(1).max(120).default("operations"),
});

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  if (!(await isOpsAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "A non-empty reply is required." }, { status: 400 });
  }

  const { id } = await context.params;
  const db = getDb();
  const [conversation] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, id))
    .limit(1);

  if (!conversation) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!conversation.humanTakeoverActive) {
    return NextResponse.json(
      { error: "Enable human takeover before replying." },
      { status: 409 },
    );
  }

  const now = new Date();
  const [message] = await db
    .insert(messages)
    .values({
      conversationId: conversation.id,
      sender: "operator",
      bodyCiphertext: encryptText(parsed.data.text),
      bodyRedacted: redactForLogs(parsed.data.text),
      metadataRedacted: { operator: parsed.data.operator },
    })
    .returning();

  await db.insert(timelineEvents).values({
    shipmentId: conversation.shipmentId,
    conversationId: conversation.id,
    eventType: "HUMAN_REPLY_SENT",
    actor: "operator",
    detailsRedacted: { messageId: message.id, operator: parsed.data.operator },
  });

  await db
    .update(conversations)
    .set({ lastMessageAt: now, updatedAt: now })
    .where(eq(conversations.id, conversation.id));

  return NextResponse.json({
    message: {
      id: message.id,
      sender: message.sender,
      text: parsed.data.text,
      createdAt: message.createdAt,
    },
  });
}
