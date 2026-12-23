import { createHash } from "node:crypto";
import type { TmsShipment } from "./types";
import { TmsHttpError } from "./client";

export type SafeWriteResult<T> =
  | { status: "written"; response: T; attempts: number }
  | { status: "reconciled"; shipment: TmsShipment; attempts: number };

export function makeIdempotencyKey(input: {
  tenantId: string;
  awb: string;
  operation: string;
  outcomeId: string;
}): string {
  const digest = createHash("sha256")
    .update(
      [
        input.tenantId,
        input.awb,
        input.operation,
        input.outcomeId,
      ].join(":"),
    )
    .digest("hex");
  return "ndr-rescue-" + digest;
}

export function isAmbiguousWriteFailure(error: unknown): boolean {
  if (error instanceof TmsHttpError) return error.status >= 500;
  return error instanceof TypeError || (error instanceof Error && error.name === "AbortError");
}

/**
 * Match the stable idempotency key where the TMS timeline exposes it. Otherwise
 * the caller should supply a stricter shipment/timestamp predicate; matching a
 * historical action name alone is not sufficient to prove this write succeeded.
 */
export function hasMatchingTimelineEvent(
  shipment: TmsShipment,
  expected: { operation: string; idempotencyKey: string },
): boolean {
  const record = shipment as Record<string, unknown>;
  const timeline = Array.isArray(record.timeline) ? record.timeline : [];
  return timeline.some((event) => {
    if (!event || typeof event !== "object") return false;
    const item = event as Record<string, unknown>;
    const key = item.idempotency_key ?? item.idempotencyKey;
    return key === expected.idempotencyKey;
  });
}

/**
 * For a POST timeout or 5xx: read current shipment state before retrying. The
 * send closure must reuse one Idempotency-Key on every attempt. This in-request
 * helper complements (does not replace) the durable tms_operations ledger.
 */
export async function writeWithReconciliation<T>(options: {
  send: () => Promise<T>;
  readShipment: () => Promise<TmsShipment>;
  reconcile: (shipment: TmsShipment) => boolean;
  isAmbiguous?: (error: unknown) => boolean;
  maxAttempts?: number;
  sleep?: (milliseconds: number) => Promise<void>;
}): Promise<SafeWriteResult<T>> {
  const maxAttempts = options.maxAttempts ?? 3;
  const sleep =
    options.sleep ??
    ((milliseconds: number) =>
      new Promise((resolve) => setTimeout(resolve, milliseconds)));
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await options.send();
      return { status: "written", response, attempts: attempt };
    } catch (error) {
      lastError = error;
      if (!(options.isAmbiguous ?? isAmbiguousWriteFailure)(error)) throw error;

      const shipment = await options.readShipment();
      if (options.reconcile(shipment)) {
        return { status: "reconciled", shipment, attempts: attempt };
      }
      if (attempt === maxAttempts) throw error;
      await sleep(Math.min(2_000, 250 * 2 ** (attempt - 1)));
    }
  }

  throw lastError;
}
