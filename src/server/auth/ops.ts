import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "dellivery_ops_session";

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifyOpsToken(candidate: string): boolean {
  const expected = process.env.OPS_ACCESS_TOKEN;
  if (!expected || !candidate) return false;
  return safeEqual(candidate, expected);
}

export async function isOpsAuthenticated(): Promise<boolean> {
  const expected = process.env.OPS_ACCESS_TOKEN;
  if (!expected) return false;

  const store = await cookies();
  const candidate = store.get(COOKIE_NAME)?.value ?? "";
  return safeEqual(candidate, expected);
}

export function opsCookieName(): string {
  return COOKIE_NAME;
}
