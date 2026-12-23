import { describe, expect, it } from "vitest";
import { detectLanguage } from "@/server/agent/language";
import { extractOutcome, allowedReattemptDate } from "@/server/agent/extractor";
import { maskPii, restorePii } from "@/server/agent/pii";
import { orchestrateCustomerReply } from "@/server/agent/orchestrator";

describe("multilingual agent", () => {
  it("detects English, Hinglish, Hindi and Tamil", () => {
    expect(detectLanguage("Please deliver tomorrow morning", "ta")).toBe("ta");
    expect(detectLanguage("Main ghar pe nahi tha, parso subah theek hai")).toBe("hinglish");
    expect(detectLanguage("कल सुबह ठीक है")).toBe("hi");
    expect(detectLanguage("நாளை காலை சரி")).toBe("ta");
  });

  it("extracts a slot and checks IST date bounds", () => {
    expect(extractOutcome("parso subah theek hai", {}, new Date("2026-12-23T00:00:00Z"))).toMatchObject({
      action: "new_slot",
      slot: "morning",
      date: "2026-12-25",
    });
    expect(allowedReattemptDate(new Date("2026-12-26T00:00:00Z"), 1)).toBeNull();
    expect(allowedReattemptDate(new Date("2026-12-23T00:00:00Z"), 4)).toBeNull();
  });

  it("recognizes STOP before other intents", () => {
    expect(extractOutcome("STOP", {})).toEqual({ action: "opt_out" });
  });

  it("redacts phone, email and pincode before an LLM prompt", () => {
    const masked = maskPii(
      "Call me at 9876543210 or a@example.com. PIN 560038",
    );
    expect(masked.redactedText).not.toContain("9876543210");
    expect(masked.redactedText).not.toContain("a@example.com");
    expect(masked.redactedText).not.toContain("560038");
    expect(restorePii(masked.redactedText, masked.placeholders)).toContain("9876543210");
  });

  it("never promises a refund or discount", async () => {
    const decision = await orchestrateCustomerReply({
      text: "Can you give me a discount?",
      reasonCode: "COD_NOT_READY",
    });
    expect(decision.outcome.action).toBe("no_promise");
    expect(decision.reply.toLowerCase()).toContain("cannot");
  });
});
