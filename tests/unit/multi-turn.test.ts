import { describe, expect, it } from "vitest";
import { extractWithHistory } from "../../src/server/agent/extractor";

const now = new Date("2026-12-21T10:00:00+05:30");

describe("answers split across messages", () => {
  it("joins day and slot", () => {
    expect(extractWithHistory("shaam ko", ["kal bhej do"], {}, now)).toEqual({
      action: "new_slot", date: "2026-12-22", slot: "evening",
    });
  });

  it("joins address and PIN code", () => {
    const result = extractWithHistory(
      "560001",
      ["12 MG Road near City Mall"],
      { city: "Bengaluru" },
      now,
    );
    expect(result).toMatchObject({ action: "corrected_address", pincode: "560001" });
  });

  it("uses the newly typed address, not the old one, for a bare PIN", () => {
    const result = extractWithHistory(
      "560025",
      ["45 Brigade Road near Metro Station"],
      { line1: "12 MG Road", city: "Bengaluru", landmark: "City Mall" },
      now,
    );
    expect(result).toMatchObject({ line1: "45 Brigade Road", landmark: "Metro Station", pincode: "560025" });
  });

  it("does not act on an unrelated message because of history", () => {
    expect(extractWithHistory("ok", ["kal bhej do"], {}, now).action).toBe("unclear");
  });
});
