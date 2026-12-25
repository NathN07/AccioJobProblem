import { describe, expect, it } from "vitest";
import { extractOutcome, extractWithHistory, hasShortPincode } from "../../src/server/agent/extractor";

const now = new Date("2026-12-21T00:00:00+05:30");
const address = { city: "Pune" };

describe("phrases seen in the pilot pack", () => {
  it.each([
    ["Maine order hi nahi kiya. Cancel karo", "rto_confirmed"],
    ["मैंने यह ऑर्डर नहीं किया। रद्द कीजिए।", "rto_confirmed"],
    ["Cash nahi tha. Online pay kar sakta hoon kya?", "switch_to_prepaid"],
    ["तुम लोग बेकार हो, परेशान मत करो।", "close_politely"],
    ["आज मैच कौन जीता?", "redirect"],
  ])("%s", (text, action) => {
    expect(extractOutcome(text, address, now).action).toBe(action);
  });

  it("keeps the whole address and only the real landmark", () => {
    expect(
      extractOutcome("Address galat hai. House 14, 2nd Cross, SBI ATM ke paas, pincode 411021", address, now),
    ).toMatchObject({ line1: "House 14, 2nd Cross", landmark: "SBI ATM", pincode: "411021" });
  });

  it("waits for a corrected PIN before writing the address", () => {
    const first = "Address galat hai. Flat 302, Sector 21, SBI ATM ke paas, pincode 41102";
    expect(hasShortPincode(first)).toBe(true);
    expect(extractOutcome(first, address, now).action).toBe("unclear");
    expect(extractWithHistory("Sorry, 411021 hai", [first], address, now)).toMatchObject({
      action: "corrected_address",
      line1: "Flat 302, Sector 21",
      landmark: "SBI ATM",
      pincode: "411021",
    });
  });

  it("does not act again on a plain confirmation", () => {
    const history = ["Flat 302, Sector 21, near SBI ATM, pincode 411021"];
    expect(extractWithHistory("Yes, correct", history, address, now).action).toBe("unclear");
  });
});
