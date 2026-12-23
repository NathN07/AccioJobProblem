import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { conversations } from "@/db/schema";
import { isOpsAuthenticated } from "@/server/auth/ops";
import { createChatToken } from "@/server/security/chat-token";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  if (!(await isOpsAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const [conversation] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(eq(conversations.id, id))
    .limit(1);

  if (!conversation) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const token = createChatToken(conversation.id);
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ?? new URL(_request.url).origin
  ).replace(/\/+$/, "");

  return NextResponse.json({
    url: baseUrl + "/chat/" + token,
    expiresInSeconds: 60 * 60 * 24 * 7,
  });
}
