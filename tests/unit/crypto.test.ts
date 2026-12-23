import { afterEach, describe, expect, it } from "vitest";
import { decryptText, encryptText } from "@/server/security/crypto";

const previousKey = process.env.APP_ENCRYPTION_KEY;

afterEach(() => {
  if (previousKey === undefined) {
    delete process.env.APP_ENCRYPTION_KEY;
  } else {
    process.env.APP_ENCRYPTION_KEY = previousKey;
  }
});

describe("application encryption", () => {
  it("round-trips customer text with authenticated encryption", () => {
    process.env.APP_ENCRYPTION_KEY = "test-only-encryption-key-0123456789";
    const encrypted = encryptText("private customer text");
    expect(encrypted).not.toContain("private customer text");
    expect(decryptText(encrypted)).toBe("private customer text");
  });

  it("rejects ciphertext tampering", () => {
    process.env.APP_ENCRYPTION_KEY = "test-only-encryption-key-0123456789";
    const encrypted = encryptText("private customer text");
    const parts = encrypted.split(".");
    parts[3] = parts[3].slice(0, -2) + "AA";
    expect(() => decryptText(parts.join("."))).toThrow();
  });

  it("requires a configured encryption key", () => {
    delete process.env.APP_ENCRYPTION_KEY;
    expect(() => encryptText("text")).toThrow("APP_ENCRYPTION_KEY");
  });
});
