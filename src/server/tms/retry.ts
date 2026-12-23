export interface RetryableFailure extends Error {
  status?: number;
  retryAfterMs?: number;
}

export type RetryOptions = {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  random?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
  shouldRetry?: (error: unknown) => boolean;
};

const defaultSleep = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

export function isTransientTmsFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const candidate = error as RetryableFailure;

  if (candidate.status === 429) return true;
  if (typeof candidate.status === "number" && candidate.status >= 500) {
    return true;
  }

  return error.name === "TypeError" || error.name === "AbortError";
}

export function retryDelayMs(
  attempt: number,
  error: unknown,
  options: Pick<RetryOptions, "baseDelayMs" | "maxDelayMs" | "random"> = {},
): number {
  const candidate: RetryableFailure | null =
    error instanceof Error ? (error as RetryableFailure) : null;
  if (candidate?.status === 429 && candidate.retryAfterMs !== undefined) {
    return Math.max(0, candidate.retryAfterMs);
  }

  const base = options.baseDelayMs ?? 250;
  const maximum = options.maxDelayMs ?? 8_000;
  const random = options.random ?? Math.random;
  const exponential = Math.min(maximum, base * 2 ** Math.max(0, attempt - 1));
  return Math.floor(exponential * (0.5 + random() * 0.5));
}

export async function withExponentialBackoff<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 5;
  const shouldRetry = options.shouldRetry ?? isTransientTmsFailure;
  const sleep = options.sleep ?? defaultSleep;

  if (maxAttempts < 1) {
    throw new Error("maxAttempts must be at least one.");
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts || !shouldRetry(error)) throw error;
      await sleep(retryDelayMs(attempt, error, options));
    }
  }

  throw lastError;
}
