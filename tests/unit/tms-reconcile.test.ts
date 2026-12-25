import { describe, expect, it } from "vitest";
import { isOutcomeApplied } from "../../src/server/tms/reconcile";

// Shape copied from the sandbox GET /v1/shipments/{awb} response.
const shipment = {
  status: "REATTEMPT_SCHEDULED",
  payment_mode: "PREPAID_PENDING",
  next_attempt: { date: "2026-12-26", slot: "evening" },
  opted_out: false,
};

describe("state based reconciliation", () => {
  it("recognises a write that succeeded although the response was lost", () => {
    expect(isOutcomeApplied({ action: "new_slot", date: "2026-12-26", slot: "evening" }, shipment)).toBe(true);
    expect(isOutcomeApplied({ action: "switch_to_prepaid" }, shipment)).toBe(true);
  });

  it("does not claim a different or missing write", () => {
    expect(isOutcomeApplied({ action: "new_slot", date: "2026-12-26", slot: "morning" }, shipment)).toBe(false);
    expect(isOutcomeApplied({ action: "opt_out" }, shipment)).toBe(false);
    expect(isOutcomeApplied({ action: "rto_confirmed", reason: "x" }, shipment)).toBe(false);
  });
});
