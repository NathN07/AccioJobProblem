import type { AgentOutcome } from "@/server/agent/outcomes";
import type { TmsShipment } from "./types";

/**
 * The sandbox timeline does not expose idempotency keys, so when a write
 * response is lost we prove success from the shipment's current state.
 */
export function isOutcomeApplied(outcome: AgentOutcome, shipment: TmsShipment): boolean {
  const record = (value: unknown) =>
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};

  switch (outcome.action) {
    case "new_slot": {
      const next = record(shipment.next_attempt);
      return next.date === outcome.date && next.slot === outcome.slot;
    }
    case "corrected_address": {
      const address = record(shipment.address);
      return (
        address.line1 === outcome.line1 &&
        address.landmark === outcome.landmark &&
        address.city === outcome.city &&
        address.pincode === outcome.pincode
      );
    }
    case "switch_to_prepaid":
      return String(shipment.payment_mode).startsWith("PREPAID");
    case "rto_confirmed":
      return shipment.status === "RTO_CONFIRMED";
    case "opt_out":
      return shipment.opted_out === true;
    default:
      return false;
  }
}
