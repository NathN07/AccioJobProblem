/**
 * Server-side failure log that is safe for PII and secrets: only the error
 * class, database/HTTP codes and a short, scrubbed message are recorded.
 */
export function describeError(error: unknown): string {
  const err = error as { name?: string; code?: string; status?: number; message?: string; cause?: { code?: string; message?: string } };
  // Drizzle's own message contains query parameters, so prefer the driver cause.
  const message = err.cause?.message ?? (err.message?.startsWith("Failed query") ? "query failed" : err.message);
  return [err.name, err.cause?.code ?? err.code ?? err.status, message]
    .filter(Boolean)
    .join(" | ")
    .replace(/postgres(?:ql)?:\/\/\S+/giu, "[db-url]")
    .replace(/\d{6,}/g, "[number]")
    .slice(0, 300);
}
