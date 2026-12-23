import { readEnv } from "@/lib/env";

export async function createSandboxTenant(
  name: string,
  options: { baseUrl?: string; fetcher?: typeof fetch } = {},
): Promise<Record<string, unknown>> {
  if (!name.trim()) throw new Error("Tenant name is required.");

  const baseUrl = (options.baseUrl ?? readEnv().TMS_BASE_URL).replace(/\/+$/, "");
  const fetcher = options.fetcher ?? fetch;
  const response = await fetcher(new URL("/v1/sandbox/tenants", baseUrl), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ name }),
  });

  const bodyText = await response.text();
  let body: unknown = {};
  if (bodyText) {
    try {
      body = JSON.parse(bodyText) as unknown;
    } catch {
      body = { message: bodyText.slice(0, 300) };
    }
  }

  if (!response.ok) {
    throw new Error("TMS tenant creation failed with HTTP " + response.status);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("TMS tenant creation returned an invalid response.");
  }
  return body as Record<string, unknown>;
}
