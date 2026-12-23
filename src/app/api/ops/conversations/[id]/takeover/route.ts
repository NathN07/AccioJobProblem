import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { conversations, timelineEvents } from "@/db/schema";
import { isOpsAuthenticated } from "@/server/auth/ops";

const schema = z.object({
  active: z.boolean(),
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
    return NextResponse.json({ error: "active boolean is required." }, { status: 400 });
  }

  const { id } = await context.params;
  const db = getDb();
  const [conversation] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, id))
    .limit(1);

  if (!conversation) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const now = new Date();
  const status = parsed.data.active ? "handed_off" : "awaiting_customer";
  await db
    .update(conversations)
    .set({
      humanTakeoverActive: parsed.data.active,
      humanTakeoverBy: parsed.data.active ? parsed.data.operator : null,
      status,
      updatedAt: now,
    })
    .where(eq(conversations.id, id));

  await db.insert(timelineEvents).values({
    shipmentId: conversation.shipmentId,
    conversationId: conversation.id,
    eventType: parsed.data.active ? "HUMAN_TAKEOVER_STARTED" : "HUMAN_TAKEOVER_ENDED",
    actor: "operator",
    detailsRedacted: { operator: parsed.data.operator },
  });

  return NextResponse.json({
    ok: true,
    humanTakeoverActive: parsed.data.active,
    status,
  });
}
