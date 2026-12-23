import { asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { conversations, messages } from "@/db/schema";
import { decryptText } from "@/server/security/crypto";
import { verifyChatToken } from "@/server/security/chat-token";

type Context = { params: Promise<{ token: string }> };

export async function GET(_request: Request, context: Context) {
  const { token } = await context.params;
  const conversationId = verifyChatToken(token);
  if (!conversationId) {
    return NextResponse.json({ error: "This chat link is invalid or expired." }, { status: 404 });
  }

  const db = getDb();
  const [conversation] = await db
    .select({
      id: conversations.id,
      status: conversations.status,
      language: conversations.language,
      humanTakeoverActive: conversations.humanTakeoverActive,
    })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1);

  if (!conversation) return NextResponse.json({ error: "Chat not found." }, { status: 404 });

  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversation.id))
    .orderBy(asc(messages.createdAt));

  return NextResponse.json({
    conversation,
    messages: rows.map((row) => ({
      id: row.id,
      sender: row.sender,
      text: decryptText(row.bodyCiphertext),
      createdAt: row.createdAt,
    })),
  });
}
