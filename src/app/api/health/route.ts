import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { describeError } from "@/lib/log-error";

export const dynamic = "force-dynamic";

export async function GET() {
  let database = "ok";
  try {
    // Fails if the connection is bad or the migration has not been applied.
    await getDb().execute(sql`select 1 from tenant_credentials limit 1`);
  } catch (error) {
    console.error("health.database failed:", describeError(error));
    const code = (error as { cause?: { code?: string } }).cause?.code;
    database = code ?? "unavailable";
  }
  const encryptionKey = (process.env.APP_ENCRYPTION_KEY?.length ?? 0) >= 32;

  return NextResponse.json({
    ok: database === "ok" && encryptionKey,
    service: "dellivery-ndr-rescue",
    database,
    encryptionKey,
    timestamp: new Date().toISOString(),
  });
}
