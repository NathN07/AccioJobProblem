import { createHash } from "node:crypto";
import { and, asc, eq, gt, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { tmsRateLimitEvents } from "@/db/schema";

export interface RateLimiter {
  acquire(credential: string): Promise<void>;
}

type Clock = {
  now: () => number;
  sleep: (milliseconds: number) => Promise<void>;
};

const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
};

/**
 * In-memory implementation for tests and local single-process development.
 * Deployments must use PostgresSlidingWindowRateLimiter to coordinate instances.
 */
export class InMemorySlidingWindowRateLimiter implements RateLimiter {
  private readonly requests = new Map<string, number[]>();

  constructor(
    private readonly limit = 25,
    private readonly windowMs = 60_000,
    private readonly clock: Clock = systemClock,
  ) {
    if (limit < 1 || limit > 29) {
      throw new Error("TMS rate limit must be between 1 and 29 requests/minute.");
    }
  }

  async acquire(credential: string): Promise<void> {
    const key = createHash("sha256").update(credential).digest("hex");

    while (true) {
      const now = this.clock.now();
      const recent = (this.requests.get(key) ?? []).filter(
        (createdAt) => now - createdAt < this.windowMs,
      );

      if (recent.length < this.limit) {
        recent.push(now);
        this.requests.set(key, recent);
        return;
      }

      this.requests.set(key, recent);
      await this.clock.sleep(Math.max(1, recent[0] + this.windowMs - now));
    }
  }
}

/**
 * Shared sliding-window limiter. A transaction-scoped advisory lock serializes
 * acquisitions for the same credential hash across application instances.
 * Old entries for the current key are cleaned up during each acquisition.
 */
export class PostgresSlidingWindowRateLimiter implements RateLimiter {
  constructor(
    private readonly limit = 25,
    private readonly windowMs = 60_000,
    private readonly clock: Clock = systemClock,
  ) {
    if (limit < 1 || limit > 29) {
      throw new Error("TMS rate limit must be between 1 and 29 requests/minute.");
    }
  }

  async acquire(credential: string): Promise<void> {
    const credentialHash = createHash("sha256")
      .update(credential)
      .digest("hex");
    const db = getDb();

    while (true) {
      const waitMs = await db.transaction(async (tx) => {
        await tx.execute(sql\`select pg_advisory_xact_lock(hashtext(\${credentialHash}))\`);

        const now = this.clock.now();
        const windowStart = new Date(now - this.windowMs);
        await tx
          .delete(tmsRateLimitEvents)
          .where(
            and(
              eq(tmsRateLimitEvents.credentialHash, credentialHash),
              lt(tmsRateLimitEvents.createdAt, windowStart),
            ),
          );

        const recent = await tx
          .select({ createdAt: tmsRateLimitEvents.createdAt })
          .from(tmsRateLimitEvents)
          .where(
            and(
              eq(tmsRateLimitEvents.credentialHash, credentialHash),
              gt(tmsRateLimitEvents.createdAt, windowStart),
            ),
          )
          .orderBy(asc(tmsRateLimitEvents.createdAt))
          .limit(this.limit);

        if (recent.length < this.limit) {
          await tx.insert(tmsRateLimitEvents).values({
            credentialHash,
            createdAt: new Date(now),
          });
          return 0;
        }

        return Math.max(
          1,
          recent[0].createdAt.getTime() + this.windowMs - now + 10,
        );
      });

      if (waitMs === 0) return;
      await this.clock.sleep(waitMs);
    }
  }
}
