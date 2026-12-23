import { describe, expect, it } from "vitest";
import { collectPages, parseTmsPage } from "@/server/tms/pagination";

describe("TMS pagination", () => {
  it("collects every page until next_page is null", async () => {
    const calls: number[] = [];
    const result = await collectPages(
      async (page) => {
        calls.push(page);
        if (page === 1) return { data: [{ id: 1 }], next_page: 2 };
        if (page === 2) return { data: [{ id: 2 }], next_page: 3 };
        return { data: [{ id: 3 }], next_page: null };
      },
      (value) => value as { id: number },
    );

    expect(result.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(calls).toEqual([1, 2, 3]);
  });

  it("rejects a cursor that does not advance", async () => {
    await expect(
      collectPages(
        async () => ({ items: [{ id: 1 }], next_page: 1 }),
        (value) => value,
      ),
    ).rejects.toThrow("non-advancing");
  });

  it("accepts an empty final page", () => {
    expect(parseTmsPage({ data: [], next_page: null }, (value) => value)).toEqual({
      items: [],
      nextPage: null,
    });
  });
});
