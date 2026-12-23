import { z } from "zod";

const envelopeSchema = z.object({
  data: z.array(z.unknown()).optional(),
  ndrs: z.array(z.unknown()).optional(),
  ndr_events: z.array(z.unknown()).optional(),
  items: z.array(z.unknown()).optional(),
  next_page: z.union([z.number().int().positive(), z.null()]),
});

export function parseTmsPage<T>(
  payload: unknown,
  parseItem: (value: unknown) => T,
): { items: T[]; nextPage: number | null } {
  if (Array.isArray(payload)) {
    throw new Error(
      "Paginated NDR response must include next_page; refusing to truncate the feed.",
    );
  }

  const parsed = envelopeSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("TMS pagination response has an unsupported shape.");
  }

  const items =
    parsed.data.data ??
    parsed.data.ndrs ??
    parsed.data.ndr_events ??
    parsed.data.items;

  if (!items) {
    throw new Error("TMS pagination response is missing its item array.");
  }

  return {
    items: items.map(parseItem),
    nextPage: parsed.data.next_page,
  };
}

export async function collectPages<T>(
  fetchPage: (page: number) => Promise<unknown>,
  parseItem: (value: unknown) => T,
  maxPages = 1_000,
): Promise<T[]> {
  const collected: T[] = [];
  let page = 1;

  while (page <= maxPages) {
    const parsed = parseTmsPage(await fetchPage(page), parseItem);
    collected.push(...parsed.items);
    if (parsed.nextPage === null) return collected;

    if (parsed.nextPage <= page) {
      throw new Error("TMS returned a non-advancing next_page cursor.");
    }
    page = parsed.nextPage;
  }

  throw new Error("TMS pagination exceeded the configured page safety limit.");
}
