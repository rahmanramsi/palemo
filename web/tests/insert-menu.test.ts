import { setupI18n } from "@lingui/core";
import { describe, expect, test } from "bun:test";

import { matchingGroups } from "../src/features/tasks/description/insert-items";

const i18n = setupI18n({ locale: "en", messages: { en: {} } });

describe("insert menu", () => {
  const ids = (query: string) =>
    matchingGroups(query, (message) => i18n._(message)).flatMap((g) => g.items.map((i) => i.id));

  test("matches from the start of a word", () => {
    expect(ids("tip")).toEqual(["callout-tip"]);
    expect(ids("kutip")).toEqual(["quote"]);
    expect(ids("numbered l")).toEqual(["ordered-list"]);
    expect(ids("zzz")).toEqual([]);
  });
});
