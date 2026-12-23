import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  agentOutcomes,
  brands,
  conversations,
  shipments,
} from "@/db/schema";
import { isOpsAuthenticated } from "@/server/auth/ops";

const RESCUED_ACTIONS = [
  "new_slot",
  "corrected_address",
  "switch_to_prepaid",
] as const;

export async function GET(request: Request) {
  if (!(await isOpsAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const reason = url.searchParams.get("reason");
  const language = url.searchParams.get("language");

  const filters = [];
  if (status && status !== "all") filters.push(eq(conversations.status, status as never));
  if (reason && reason !== "all") filters.push(eq(shipments.reasonCode, reason));
  if (language && language !== "all") filters.push(eq(conversations.language, language as never));

  const db = getDb();
  const rows = await db
    .select({
      conversationId: conversations.id,
      shipmentId: shipments.id,
      awb: shipments.awb,
      brand: brands.name,
      reasonCode: shipments.reasonCode,
      status: conversations.status,
      language: conversations.language,
      humanTakeoverActive: conversations.humanTakeoverActive,
      createdAt: conversations.createdAt,
      updatedAt: conversations.updatedAt,
      resolvedAt: conversations.resolvedAt,
    })
    .from(conversations)
    .innerJoin(shipments, eq(conversations.shipmentId, shipments.id))
    .leftJoin(brands, eq(shipments.brandId, brands.id))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(conversations.updatedAt))
    .limit(200);

  const all = await db
    .select({
      id: conversations.id,
      status: conversations.status,
      createdAt: conversations.createdAt,
      resolvedAt: conversations.resolvedAt,
    })
    .from(conversations);

  const rescuedRows = await db
    .select({ conversationId: agentOutcomes.conversationId })
    .from(agentOutcomes)
    .where(
      and(
        inArray(agentOutcomes.action, [...RESCUED_ACTIONS]),
        isNotNull(agentOutcomes.customerConfirmedAt),
      ),
    );

  const rescuedIds = new Set(rescuedRows.map((row) => row.conversationId));
  const resolvedRows = all.filter(
    (row) => row.resolvedAt && ["resolved", "closed"].includes(row.status),
  );
  const totalContacted = all.length;
  const resolved = resolvedRows.length;
  const averageSeconds =
    resolvedRows.length === 0
      ? 0
      : Math.round(
          resolvedRows.reduce(
            (sum, row) =>
              sum + (row.resolvedAt!.getTime() - row.createdAt.getTime()) / 1_000,
            0,
          ) / resolvedRows.length,
        );

  return NextResponse.json({
    kpis: {
      contacted: totalContacted,
      resolved,
      rescued: rescuedIds.size,
      rescuedPercent:
        totalContacted === 0
          ? 0
          : Math.round((rescuedIds.size / totalContacted) * 1000) / 10,
      averageResolveSeconds: averageSeconds,
    },
    conversations: rows,
  });
}
