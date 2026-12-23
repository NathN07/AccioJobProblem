import { describe, expect, it, vi } from "vitest";
import {
  isAmbiguousWriteFailure,
  makeIdempotencyKey,
  writeWithReconciliation,
} from "@/server/tms/writeback";
import { TmsHttpError } from "@/server/tms/client";

describe("TMS write-back reconciliation", () => {
  it("creates a deterministic opaque idempotency key", () => {
    const input = {
      tenantId: "tenant-1",
      awb: "AWB-100",
      operation: "reattempt",
      outcomeId: "outcome-1",
    };
    expect(makeIdempotencyKey(input)).toBe(makeIdempotencyKey(input));
    expect(makeIdempotencyKey(input)).not.toContain("AWB-100");
  });

  it("treats 5xx and network failures as ambiguous, but not 429", () => {
    expect(isAmbiguousWriteFailure(new TmsHttpError("server", 500, {}))).toBe(true);
    expect(isAmbiguousWriteFailure(new TypeError("socket closed"))).toBe(true);
    expect(isAmbiguousWriteFailure(new TmsHttpError("limited", 429, {}))).toBe(false);
  });

  it("reads shipment state after an ambiguous timeout before retrying", async () => {
    const send = vi.fn().mockRejectedValue(new TypeError("socket closed"));
    const readShipment = vi.fn().mockResolvedValue({
      timeline: [{ idempotency_key: "the-operation-key" }],
    });

    const result = await writeWithReconciliation({
      send,
      readShipment,
      reconcile: (shipment) =>
        Array.isArray(shipment.timeline) &&
        shipment.timeline.some(
          (event) =>
            (event as Record<string, unknown>).idempotency_key ===
            "the-operation-key",
        ),
      sleep: async () => undefined,
    });

    expect(result.status).toBe("reconciled");
    expect(send).toHaveBeenCalledTimes(1);
    expect(readShipment).toHaveBeenCalledTimes(1);
  });

  it("retries only after reconciliation confirms that the write is absent", async () => {
    const send = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new TypeError("socket closed"))
      .mockResolvedValueOnce("created");
    const readShipment = vi.fn().mockResolvedValue({ timeline: [] });

    const result = await writeWithReconciliation({
      send,
      readShipment,
      reconcile: () => false,
      sleep: async () => undefined,
    });

    expect(result).toEqual({
      status: "written",
      response: "created",
      attempts: 2,
    });
    expect(send).toHaveBeenCalledTimes(2);
  });
});
