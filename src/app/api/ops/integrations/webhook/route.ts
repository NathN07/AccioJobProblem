import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { tenantCredentials } from "@/db/schema";
import { isOpsAuthenticated } from "@/server/auth/ops";
import { decryptText } from "@/server/security/crypto";
import { createProductionTmsClient } from "@/server/tms/client";

export async function POST(request: Request) {
  if (!(await isOpsAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin
  ).replace(/\/+$/, "");
  const db = getDb();
  const credentials = await db.select().from(tenantCredentials);

  let registered = 0;
  let failed = 0;
  for (const credential of credentials) {
    try {
      const client = createProductionTmsClient(
        decryptText(credential.apiKeyCiphertext),
      );
      await client.registerWebhook(
        baseUrl + "/api/webhooks/tms/" + credential.tenantRef,
      );
      registered += 1;
    } catch {
      failed += 1;
    }
  }

  return NextResponse.json({
    registered,
    failed,
    tenants: credentials.length,
  });
}
