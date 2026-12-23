import { describe, expect, it } from "vitest";
import { readEnv } from "@/lib/env";

describe("readEnv", () => {
  it("uses safe development defaults", () => {
    const env = readEnv({});

    expect(env.TMS_RATE_LIMIT_PER_MINUTE).toBe(25);
    expect(env.ENABLE_EVAL_HOOKS).toBe(false);
    expect(env.LLM_PROVIDER).toBe("mock");
  });

  it("rejects a rate limit that reaches the sandbox ceiling", () => {
    expect(() =>
      readEnv({ TMS_RATE_LIMIT_PER_MINUTE: "30" }),
    ).toThrow();
  });

  it("only enables eval hooks when explicitly set to true", () => {
    expect(readEnv({ ENABLE_EVAL_HOOKS: "true" }).ENABLE_EVAL_HOOKS).toBe(
      true,
    );
    expect(readEnv({ ENABLE_EVAL_HOOKS: "false" }).ENABLE_EVAL_HOOKS).toBe(
      false,
    );
  });
});
