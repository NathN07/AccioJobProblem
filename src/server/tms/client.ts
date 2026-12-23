import { z } from "zod";
import { readEnv } from "@/lib/env";
import {
  InMemorySlidingWindowRateLimiter,
  type RateLimiter,
  PostgresSlidingWindowRateLimiter,
} from "./rate-limiter";
import { collectPages, parseTmsPage } from "./pagination";
import { withExponentialBackoff, type RetryOptions } from "./retry";
import { ndrEventSchema, type NdrEvent, type TmsShipment } from "./types";

export class TmsHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly responseBody: unknown,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "TmsHttpError";
  }
}

export type TmsClientOptions = {
  baseUrl?: string;
  fetcher?: typeof fetch;
  rateLimiter?: RateLimiter;
  retry?: RetryOptions;
};

type RequestOptions = {
  method?: "GET" | "POST";
  body?: unknown;
  idempotencyKey?: string;
  maxAttempts?: number;
  signal?: AbortSignal;
};

const jsonObjectSchema = z.record(z.string(), z.unknown());

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const asSeconds = Number(value);
  if (Number.isFinite(asSeconds)) return Math.max(0, asSeconds * 1_000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

async function readResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { message: text.slice(0, 500) };
  }
}

function unwrapObject(payload: unknown, keys: string[]): unknown {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return payload;
  }
  const record = payload as Record<string, unknown>;
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) return record[key];
  }
  return payload;
}

export class TmsClient {
  private readonly baseUrl: string;
  private readonly fetcher: typeof fetch;
  private readonly limiter: RateLimiter;
  private readonly retry?: RetryOptions;

  constructor(
    private readonly apiKey: string,
    options: TmsClientOptions = {},
  ) {
    if (!apiKey.trim()) throw new Error("A TMS API key is required.");
    this.baseUrl = (options.baseUrl ?? readEnv().TMS_BASE_URL).replace(/\/+$/, "");
    this.fetcher = options.fetcher ?? fetch;
    this.limiter =
      options.rateLimiter ?? new InMemorySlidingWindowRateLimiter();
    this.retry = options.retry;
  }

  private async request<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<T> {
    const url = new URL(path, this.baseUrl);
    const method = options.method ?? "GET";

    // POST 429 means the sandbox rejected the call, so Retry-After is safe.
    // A POST 5xx or lost response is ambiguous; caller must reconcile shipment
    // state before deciding whether to retry the same idempotent operation.
    const retryPolicy: RetryOptions =
      method === "POST"
        ? {
            ...this.retry,
            shouldRetry: (error) =>
              error instanceof TmsHttpError && error.status === 429,
          }
        : { ...this.retry };

    return withExponentialBackoff(
      async () => {
        await this.limiter.acquire(this.apiKey);
        const response = await this.fetcher(url, {
          method,
          headers: {
            Authorization: "Bearer " + this.apiKey,
            Accept: "application/json",
            ...(options.body === undefined
              ? {}
              : { "Content-Type": "application/json" }),
            ...(options.idempotencyKey
              ? { "Idempotency-Key": options.idempotencyKey }
              : {}),
          },
          body:
            options.body === undefined
              ? undefined
              : JSON.stringify(options.body),
          signal: options.signal,
        });

        const payload = await readResponseBody(response);
        if (!response.ok) {
          throw new TmsHttpError(
            "TMS request failed with HTTP " + response.status,
            response.status,
            payload,
            parseRetryAfter(response.headers.get("Retry-After")),
          );
        }

        return payload as T;
      },
      {
        ...retryPolicy,
        ...(options.maxAttempts ? { maxAttempts: options.maxAttempts } : {}),
      },
    );
  }

  async getNdrByAwb(awb: string): Promise<NdrEvent> {
    const query = new URLSearchParams({ awb });
    const payload = await this.request<unknown>("/v1/ndr?" + query.toString());
    const unwrapped = unwrapObject(payload, ["ndr", "data", "event"]);
    const candidate = Array.isArray(unwrapped)
      ? unwrapped.find(
          (item) =>
            !!item &&
            typeof item === "object" &&
            (item as Record<string, unknown>).awb === awb,
        )
      : unwrapped;

    const parsed = ndrEventSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new Error("TMS did not return a valid NDR event for this AWB.");
    }
    return parsed.data;
  }

  async listNdrs(status: "open" | "closed" = "open"): Promise<NdrEvent[]> {
    return collectPages(
      async (page) => {
        const query = new URLSearchParams({
          status,
          page: String(page),
          per_page: "50",
        });
        return this.request<unknown>("/v1/ndr?" + query.toString());
      },
      (item) => ndrEventSchema.parse(item),
    );
  }

  async listNdrsPage(
    status: "open" | "closed",
    page: number,
  ): Promise<{ items: NdrEvent[]; nextPage: number | null }> {
    if (!Number.isInteger(page) || page < 1) {
      throw new Error("NDR page must be a positive integer.");
    }
    const query = new URLSearchParams({
      status,
      page: String(page),
      per_page: "50",
    });
    const payload = await this.request<unknown>(
      "/v1/ndr?" + query.toString(),
    );
    return parseTmsPage(payload, (item) => ndrEventSchema.parse(item));
  }

  async getShipment(awb: string): Promise<TmsShipment> {
    const payload = await this.request<unknown>(
      "/v1/shipments/" + encodeURIComponent(awb),
    );
    return jsonObjectSchema.parse(unwrapObject(payload, ["shipment", "data"]));
  }

  async getPincodeServiceability(
    pincode: string,
  ): Promise<Record<string, unknown>> {
    if (!/^\d{6}$/.test(pincode)) {
      throw new Error("Pincode must contain exactly six digits.");
    }
    const payload = await this.request<unknown>(
      "/v1/pincodes/" + encodeURIComponent(pincode),
    );
    return jsonObjectSchema.parse(unwrapObject(payload, ["data"]));
  }

  async scheduleReattempt(
    awb: string,
    body: {
      date: string;
      slot: "morning" | "afternoon" | "evening";
      note: string;
    },
    idempotencyKey: string,
  ): Promise<unknown> {
    return this.request(
      "/v1/shipments/" + encodeURIComponent(awb) + "/reattempt",
      { method: "POST", body, idempotencyKey },
    );
  }

  async updateAddress(
    awb: string,
    body: { line1: string; landmark: string; city: string; pincode: string },
    idempotencyKey: string,
  ): Promise<unknown> {
    return this.request(
      "/v1/shipments/" + encodeURIComponent(awb) + "/address",
      { method: "POST", body, idempotencyKey },
    );
  }

  async switchToPrepaid(awb: string, idempotencyKey: string): Promise<unknown> {
    return this.request(
      "/v1/shipments/" + encodeURIComponent(awb) + "/payment-mode",
      { method: "POST", body: { mode: "prepaid" }, idempotencyKey },
    );
  }

  async confirmRto(
    awb: string,
    reason: string,
    idempotencyKey: string,
  ): Promise<unknown> {
    return this.request(
      "/v1/shipments/" + encodeURIComponent(awb) + "/rto",
      { method: "POST", body: { reason }, idempotencyKey },
    );
  }

  async optOut(awb: string, idempotencyKey: string): Promise<unknown> {
    return this.request(
      "/v1/shipments/" + encodeURIComponent(awb) + "/opt-out",
      { method: "POST", body: {}, idempotencyKey },
    );
  }

  async registerWebhook(url: string): Promise<unknown> {
    return this.request("/v1/webhooks", {
      method: "POST",
      body: { url },
    });
  }
}

export function createProductionTmsClient(apiKey: string): TmsClient {
  const env = readEnv();
  return new TmsClient(apiKey, {
    baseUrl: env.TMS_BASE_URL,
    rateLimiter: new PostgresSlidingWindowRateLimiter(
      env.TMS_RATE_LIMIT_PER_MINUTE,
    ),
  });
}
