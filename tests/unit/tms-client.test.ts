import { describe, expect, it, vi } from "vitest";
import { TmsClient } from "@/server/tms/client";
import { InMemorySlidingWindowRateLimiter } from "@/server/tms/rate-limiter";

const event = {
  ndr_id: "NDR-1",
  awb: "AWB-1",
  reason_code: "CUSTOMER_NOT_REACHABLE",
  customer: { name: "Test Customer", phone: "9000000000" },
  address: { line1: "1 Test Road", city: "Pune", pincode: "411001" },
};

function createClient(fetcher: typeof fetch) {
  return new TmsClient("sandbox-key", {
    baseUrl: "https://tms.example",
    fetcher,
    rateLimiter: new InMemorySlidingWindowRateLimiter(),
    retry: { sleep: async () => undefined },
  });
}

describe("TmsClient", () => {
  it("sends bearer auth and retrieves an NDR by AWB", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: [event], next_page: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(createClient(fetcher).getNdrByAwb("AWB-1")).resolves.toMatchObject({
      ndr_id: "NDR-1",
      awb: "AWB-1",
    });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toContain("/v1/ndr?awb=AWB-1");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer sandbox-key",
    );
  });

  it("does not blindly retry a POST after an ambiguous 500", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ message: "temporary" }), { status: 500 }),
    );

    await expect(
      createClient(fetcher).switchToPrepaid("AWB-1", "stable-operation-key"),
    ).rejects.toThrow("HTTP 500");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("Idempotency-Key"))
      .toBe("stable-operation-key");
  });

  it("rejects malformed pincodes before making a request", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(
      createClient(fetcher).getPincodeServiceability("56003"),
    ).rejects.toThrow("six digits");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("retries a safe 429 response using Retry-After", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response("{}", {
          status: 429,
          headers: { "Retry-After": "0" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );

    await createClient(fetcher).switchToPrepaid("AWB-1", "same-key");
    expect(fetcher).toHaveBeenCalledTimes(2);
    for (const [, init] of fetcher.mock.calls) {
      expect(new Headers(init?.headers).get("Idempotency-Key")).toBe("same-key");
    }
  });
});
