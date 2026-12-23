import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { opsCookieName, verifyOpsToken } from "@/server/auth/ops";

const schema = z.object({ token: z.string().min(1).max(500) });

export async function POST(request: Request) {
  if (!process.env.OPS_ACCESS_TOKEN) {
    return NextResponse.json(
      { error: "OPS_ACCESS_TOKEN is not configured." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success || !verifyOpsToken(parsed.data.token)) {
    return NextResponse.json({ error: "Invalid access token." }, { status: 401 });
  }

  const store = await cookies();
  store.set(opsCookieName(), parsed.data.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const store = await cookies();
  store.delete(opsCookieName());
  return NextResponse.json({ ok: true });
}
