import { describe, expect, it, vi } from "vitest";
import {
  retryDelayMs,
  withExponentialBackoff,
} from "@/server/tms/retry";
import { TmsHttpError } from "@/server/tms/client";

describe("TMS retry policy", () => {
  it("retries intermittent 500 responses with exponential backoff", async () => {
    const sleep = vi.fn(async () => undefined);
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new TmsHttpError("server error", 500, {}))
      .mockResolvedValueOnce("ok");

    await expect(
      withExponentialBackoff(operation, {
        sleep,
        random: () => 0,
        baseDelayMs: 100,
      }),
    ).resolves.toBe("ok");

    expect(operation).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(50);
  });

  it("honours Retry-After for 429 responses", () => {
    const error = new TmsHttpError("rate limited", 429, {}, 1_250);
    expect(retryDelayMs(1, error)).toBe(1_250);
  });

  it("does not retry ordinary 4xx errors", async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(new TmsHttpError("bad request", 400, {}));

    await expect(withExponentialBackoff(operation)).rejects.toThrow(
      "bad request",
    );
    expect(operation).toHaveBeenCalledTimes(1);
  });
});
