import { describe, expect, test } from "bun:test";

import type { KnowledgeItem } from "../src/api/generated/model/knowledgeItem";
import { knowledgeSections } from "../src/features/knowledge/list-model";

const item = (id: string, title = id) => ({ id, title }) as KnowledgeItem;
const ids = (items: KnowledgeItem[]) => items.map(({ id }) => id);

describe("knowledge sections", () => {
  test("keep the given order when the server order changes", () => {
    const { recent } = knowledgeSections([item("b"), item("a")], [], ["a", "b"]);
    expect(ids(recent)).toEqual(["a", "b"]);
  });

  test("leave a newly opened document in its place until the order is taken again", () => {
    const { recent, others } = knowledgeSections(
      [item("c"), item("a")],
      [item("b"), item("c")],
      ["a"],
    );
    expect(ids(recent)).toEqual(["a"]);
    expect(ids(others)).toEqual(["b", "c"]);
  });

  test("show the latest title and drop documents that are gone", () => {
    const { recent } = knowledgeSections([item("a", "Old")], [item("a", "New")], ["a", "gone"]);
    expect(recent).toEqual([item("a", "New")]);
  });
});
