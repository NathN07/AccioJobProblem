import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { timelineEvents, tmsOperations } from "@/db/schema";
import { encryptJson } from "@/server/security/crypto";
import { makeIdempotencyKey, writeWithReconciliation, isAmbiguousWriteFailure } from "./writeback";
import { hasMatchingTimelineEvent } from "./writeback";
import type { TmsClient } from "./client";
import type { TmsShipment } from "./types";

export async function executeTmsOperation(input: {
  client: TmsClient;
  tenantId: string;
  shipmentId: string;
  conversationId: string;
  awb: string;
  operation: string;
  outcomeId: string;
  payload: unknown;
  payloadRedacted: Record<string, unknown>;
  send: (idempotencyKey: string) => Promise<unknown>;
  reconcile?: (shipment: TmsShipment) => boolean;
}): Promise<{ idempotencyKey: string; alreadyApplied: boolean }> {
  const db = getDb();
  const idempotencyKey = makeIdempotencyKey({
    tenantId: input.tenantId,
    awb: input.awb,
    operation: input.operation,
    outcomeId: input.outcomeId,
  });

  await db
    .insert(tmsOperations)
    .values({
      shipmentId: input.shipmentId,
      conversationId: input.conversationId,
      operationType: input.operation,
      idempotencyKey,
      status: "pending",
      requestPayloadCiphertext: encryptJson(input.payload),
      requestPayloadRedacted: input.payloadRedacted,
    })
    .onConflictDoNothing();

  const [operation] = await db
    .select()
    .from(tmsOperations)
    .where(eq(tmsOperations.idempotencyKey, idempotencyKey))
    .limit(1);

  if (!operation) {
    throw new Error("Could not create or retrieve the TMS operation record.");
  }

  if (operation.status === "succeeded") {
    return { idempotencyKey, alreadyApplied: true };
  }

  const reconcile = (shipment: TmsShipment) =>
    hasMatchingTimelineEvent(shipment, {
      operation: input.operation,
      idempotencyKey,
    }) ||
    (input.reconcile ? input.reconcile(shipment) : false);

  // An in-progress or uncertain operation may have succeeded before the
  // previous process lost its response. Read TMS state before any new POST.
  if (
    operation.status === "in_progress" ||
    operation.status === "reconciliation_required"
  ) {
    const current = await input.client.getShipment(input.awb);
    if (reconcile(current)) {
      await db
        .update(tmsOperations)
        .set({
          status: "succeeded",
          responsePayloadRedacted: { reconciled: true },
          updatedAt: new Date(),
        })
        .where(eq(tmsOperations.id, operation.id));
      await db.insert(timelineEvents).values({
        shipmentId: input.shipmentId,
        conversationId: input.conversationId,
        eventType: "TMS_WRITEBACK_RECONCILED",
        actor: "tms",
        detailsRedacted: { operation: input.operation },
      });
      return { idempotencyKey, alreadyApplied: true };
    }
  }

  await db
    .update(tmsOperations)
    .set({
      status: "in_progress",
      attemptCount: operation.attemptCount + 1,
      updatedAt: new Date(),
    })
    .where(eq(tmsOperations.id, operation.id));

  try {
    const result = await writeWithReconciliation({
      send: () => input.send(idempotencyKey),
      readShipment: () => input.client.getShipment(input.awb),
      reconcile,
      isAmbiguous: isAmbiguousWriteFailure,
      maxAttempts: 3,
    });

    await db
      .update(tmsOperations)
      .set({
        status: "succeeded",
        responsePayloadRedacted: {
          acknowledged: true,
          reconciled: result.status === "reconciled",
        },
        lastErrorRedacted: null,
        updatedAt: new Date(),
      })
      .where(eq(tmsOperations.id, operation.id));

    await db.insert(timelineEvents).values({
      shipmentId: input.shipmentId,
      conversationId: input.conversationId,
      eventType: "TMS_WRITEBACK_SUCCEEDED",
      actor: "tms",
      detailsRedacted: {
        operation: input.operation,
        idempotencyKey,
        reconciled: result.status === "reconciled",
      },
    });

    return {
      idempotencyKey,
      alreadyApplied: result.status === "reconciled",
    };
  } catch (error) {
    const ambiguous = isAmbiguousWriteFailure(error);
    await db
      .update(tmsOperations)
      .set({
        status: ambiguous ? "reconciliation_required" : "failed",
        lastErrorRedacted: ambiguous
          ? "AMBIGUOUS_WRITE_OUTCOME"
          : "TMS_WRITE_REJECTED",
        updatedAt: new Date(),
      })
      .where(eq(tmsOperations.id, operation.id));

    await db.insert(timelineEvents).values({
      shipmentId: input.shipmentId,
      conversationId: input.conversationId,
      eventType: "TMS_WRITEBACK_FAILED",
      actor: "tms",
      detailsRedacted: {
        operation: input.operation,
        failure: ambiguous ? "ambiguous" : "rejected",
      },
    });
    throw error;
  }
}
