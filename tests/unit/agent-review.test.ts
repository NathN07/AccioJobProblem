import { describe, expect, it } from "vitest";
import { extractOutcome, isStopRequest } from "../../src/server/agent/extractor";

describe("review regressions", () => {
  it("detects STOP requests that are not at the start", () => {
    expect(isStopRequest("please stop")).toBe(true);
    expect(isStopRequest("Kindly stop messaging me")).toBe(true);
    expect(isStopRequest("the bus stop is near my house")).toBe(false);
  });

  it("does not switch to prepaid when the customer refuses it", () => {
    expect(extractOutcome("I can't pay online", {}).action).not.toBe("switch_to_prepaid");
    expect(extractOutcome("online payment nahi karna", {}).action).not.toBe("switch_to_prepaid");
    expect(extractOutcome("I will pay online", {}).action).toBe("switch_to_prepaid");
  });

  it("understands Hindi online payment", () => {
    expect(extractOutcome("ऑनलाइन भुगतान करूंगा", {}).action).toBe("switch_to_prepaid");
  });

  it("flags only explicit human requests for handover", () => {
    expect(extractOutcome("please call me", {})).toEqual({ action: "redirect", wantsHuman: true });
    expect(extractOutcome("what is the cricket score", {})).toEqual({ action: "redirect" });
  });
});
