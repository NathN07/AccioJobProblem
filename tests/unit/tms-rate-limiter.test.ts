import { describe, expect, it } from "vitest";
import { InMemorySlidingWindowRateLimiter } from "@/server/tms/rate-limiter";

describe("sliding-window rate limiter", () => {
  it("waits until the oldest request leaves the window", async () => {
    let now = 0;
    const sleeps: number[] = [];
    const limiter = new InMemorySlidingWindowRateLimiter(2, 1_000, {
      now: () => now,
      sleep: async (milliseconds) => {
        sleeps.push(milliseconds);
        now += milliseconds;
      },
    });

    await limiter.acquire("tenant-key");
    await limiter.acquire("tenant-key");
    await limiter.acquire("tenant-key");
    expect(sleeps).toEqual([1_000]);
  });

  it("keeps separate budgets for separate TMS keys", async () => {
    let now = 0;
    const limiter = new InMemorySlidingWindowRateLimiter(1, 1_000, {
      now: () => now,
      sleep: async (milliseconds) => {
        now += milliseconds;
      },
    });

    await limiter.acquire("key-a");
    await limiter.acquire("key-b");
    expect(now).toBe(0);
  });

  it("rejects a cap at the sandbox ceiling", () => {
    expect(() => new InMemorySlidingWindowRateLimiter(30)).toThrow();
  });
});
