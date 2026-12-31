import { expect, test } from "bun:test";

import { nextSort, sortParts } from "../src/features/knowledge/list-sort";
import { shownRecents, steadyOrder } from "../src/features/knowledge/recents";

test("without a chosen order the list is newest first", () => {
  expect(sortParts(undefined)).toEqual({ by: "updated_at", dir: "desc" });
  expect(sortParts("updated_by_asc")).toEqual({ by: "updated_by", dir: "asc" });
});

test("a column starts in its usual direction and then turns around", () => {
  expect(nextSort(undefined, "title")).toBe("title_asc");
  expect(nextSort("title_asc", "title")).toBe("title_desc");
  expect(nextSort("title_desc", "title")).toBe("title_asc");
  expect(nextSort(undefined, "updated_at")).toBe("updated_at_asc");
  expect(nextSort("updated_at_asc", "updated_at")).toBeUndefined();
  expect(nextSort("kind_desc", "updated_at")).toBeUndefined();
});

test("opening a document already listed keeps its place", () => {
  expect(steadyOrder(["a", "b", "c"], ["c", "a", "b"])).toEqual(["a", "b", "c"]);
  expect(steadyOrder(["a", "b", "c"], ["d", "c", "a"])).toEqual(["d", "a", "c"]);
});

test("recently opened shows five and leaves out pinned documents", () => {
  const items = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id }));
  expect(shownRecents(items, new Set(["b"]), []).map(({ id }) => id)).toEqual([
    "a",
    "c",
    "d",
    "e",
    "f",
  ]);
  expect(shownRecents(items, new Set(), ["e", "a"]).map(({ id }) => id)).toEqual([
    "b",
    "c",
    "d",
    "e",
    "a",
  ]);
});
