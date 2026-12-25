import { NextResponse } from "next/server";
import { z } from "zod";
import { describeError } from "@/lib/log-error";
import { readEnv } from "@/lib/env";
import { createProductionTmsClient } from "@/server/tms/client";
import { createConversationFromNdr } from "@/server/services/conversations";

const requestSchema = z.object({
  awb: z.string().trim().min(4).max(80),
  tms_api_key: z.string().trim().min(8).max(500),
});

export async function POST(request: Request) {
  const env = readEnv();
  if (!env.ENABLE_EVAL_HOOKS) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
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
      { error: "awb and tms_api_key are required." },
      { status: 400 },
    );
  }

  try {
    const client = createProductionTmsClient(parsed.data.tms_api_key);
    const ndr = await client.getNdrByAwb(parsed.data.awb);
    const conversation = await createConversationFromNdr(
      ndr,
      parsed.data.tms_api_key,
    );

    return NextResponse.json({
      conversation_id: conversation.conversationId,
      messages: [{ text: conversation.openingText }],
    });
  } catch (error) {
    console.error("eval.create failed:", describeError(error));
    // Never reflect the supplied TMS key or raw sandbox response into logs/API.
    return NextResponse.json(
      { error: "Unable to create a rescue conversation for this AWB." },
      { status: 502 },
    );
  }
}
