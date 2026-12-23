import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { tenantCredentials, timelineEvents } from "@/db/schema";
import { decryptText } from "@/server/security/crypto";
import { createConversationFromNdr } from "@/server/services/conversations";
import { ndrEventSchema } from "@/server/tms/types";

type Context = { params: Promise<{ tenantRef: string }> };

const webhookSchema = z
  .object({
    event: z.string(),
    data: z.unknown().optional(),
    ndr: z.unknown().optional(),
  })
  .passthrough();

export async function POST(request: Request, context: Context) {
  const { tenantRef } = await context.params;
  if (!/^[a-f0-9]{32}$/i.test(tenantRef)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid webhook payload." },
      { status: 400 },
    );
  }

  const parsed = webhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid webhook payload." },
      { status: 400 },
    );
  }

  if (parsed.data.event !== "ndr.created") {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const ndr = ndrEventSchema.safeParse(parsed.data.data ?? parsed.data.ndr);
  if (!ndr.success) {
    return NextResponse.json(
      { error: "Invalid NDR event payload." },
      { status: 400 },
    );
  }

  const db = getDb();
  const [credential] = await db
    .select()
    .from(tenantCredentials)
    .where(eq(tenantCredentials.tenantRef, tenantRef))
    .limit(1);

  if (!credential) {
    return NextResponse.json({ error: "Unknown webhook tenant." }, { status: 404 });
  }

  try {
    const apiKey = decryptText(credential.apiKeyCiphertext);
    const created = await createConversationFromNdr(ndr.data, apiKey);

    await db.insert(timelineEvents).values({
      shipmentId: created.shipmentId,
      conversationId: created.conversationId,
      eventType: "TMS_WEBHOOK_RECEIVED",
      actor: "tms",
      detailsRedacted: {
        ndrId: ndr.data.ndr_id,
        awb: ndr.data.awb,
        reasonCode: ndr.data.reason_code,
      },
    });

    return NextResponse.json({
      ok: true,
      conversation_id: created.conversationId,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to process the TMS webhook." },
      { status: 500 },
    );
  }
}
