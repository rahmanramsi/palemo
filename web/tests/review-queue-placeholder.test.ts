import { describe, expect, test } from "bun:test";
import type { Query } from "@tanstack/react-query";

import { sameQueuePlaceholder } from "../src/features/reviews/queries";

type Page = { items: string[] };

const previousQuery = (status: string) =>
  ({ queryKey: ["/api/v1/me/reviews", { division_id: "d", status }] }) as unknown as Query<
    Page,
    Error,
    Page,
    readonly unknown[]
  >;

describe("sameQueuePlaceholder", () => {
  const waiting: Page = { items: ["waiting row"] };

  test("switching to Decided never shows the Waiting rows", () => {
    expect(sameQueuePlaceholder<Page, Error>("decided")(waiting, previousQuery("pending"))).toBe(
      undefined,
    );
    expect(sameQueuePlaceholder<Page, Error>("pending")(waiting, previousQuery("decided"))).toBe(
      undefined,
    );
  });

  test("paging within the same list keeps the previous page", () => {
    expect(sameQueuePlaceholder<Page, Error>("pending")(waiting, previousQuery("pending"))).toBe(
      waiting,
    );
  });

  test("first load has no placeholder", () => {
    expect(sameQueuePlaceholder<Page, Error>("decided")(undefined, undefined)).toBe(undefined);
  });
});
