import { createHmac, timingSafeEqual } from "node:crypto";

function secret(): string {
  const value = process.env.APP_ENCRYPTION_KEY;
  if (!value || value.length < 32) {
    throw new Error("APP_ENCRYPTION_KEY is required for signed chat links.");
  }
  return value;
}

function signature(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createChatToken(
  conversationId: string,
  ttlSeconds = 60 * 60 * 24 * 7,
): string {
  const expiresAt = Math.floor(Date.now() / 1_000) + ttlSeconds;
  const payload = conversationId + "." + String(expiresAt);
  return payload + "." + signature("chat:" + payload);
}

export function verifyChatToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [conversationId, expiryText, suppliedSignature] = parts;
  const expiresAt = Number(expiryText);
  if (
    !/^[0-9a-f-]{36}$/i.test(conversationId) ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= Math.floor(Date.now() / 1_000)
  ) {
    return null;
  }

  const expected = signature("chat:" + conversationId + "." + expiryText);
  const supplied = Buffer.from(suppliedSignature);
  const calculated = Buffer.from(expected);
  if (
    supplied.length !== calculated.length ||
    !timingSafeEqual(supplied, calculated)
  ) {
    return null;
  }
  return conversationId;
}

/**
 * Internal server-to-server authorization for reusing the evaluator's message
 * handler from the public web-chat route while keeping eval hooks disabled.
 */
export function createInternalCallSignature(conversationId: string): string {
  return signature("internal-chat:" + conversationId);
}

export function verifyInternalCallSignature(
  conversationId: string,
  supplied: string | null,
): boolean {
  if (!supplied) return false;
  const expected = createInternalCallSignature(conversationId);
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
