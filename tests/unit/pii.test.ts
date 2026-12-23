import { describe, expect, it } from "vitest";
import { maskPii, restorePii } from "@/server/agent/pii";

describe("PII masking", () => {
  it("masks known customer fields, phone, email and pincode", () => {
    const masked = maskPii(
      "Call Kavya Sharma at 9876543210 or kavya@example.com, PIN 560038",
      {
        customerName: "Kavya Sharma",
        phone: "9876543210",
        pincode: "560038",
      },
    );

    expect(masked.redactedText).not.toContain("Kavya Sharma");
    expect(masked.redactedText).not.toContain("9876543210");
    expect(masked.redactedText).not.toContain("kavya@example.com");
    expect(masked.redactedText).not.toContain("560038");
    expect(restorePii(masked.redactedText, masked.placeholders)).toContain(
      "Kavya Sharma",
    );
  });

  it("masks names and address fragments included in a new customer reply", () => {
    const masked = maskPii(
      "My name is Kavya Sharma. My address is 108 Civil Lines, Mumbai. PIN 400013",
    );
    expect(masked.redactedText).not.toContain("Kavya Sharma");
    expect(masked.redactedText).not.toContain("108 Civil Lines");
    expect(masked.redactedText).not.toContain("400013");
  });
});
