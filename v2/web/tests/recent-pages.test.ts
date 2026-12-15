import { describe, expect, test } from "bun:test";

import type { Tab } from "../src/app/workspace-tabs/model";
import { RECENT_PAGES_LIMIT, recentTabs } from "../src/app/workspace-tabs/recent-pages";

const tab = (id: string, href: string, lastActiveAt: number): Tab => ({
  id,
  routeId: id,
  params: {},
  search: {},
  pinned: false,
  href,
  lastActiveAt,
});

describe("recentTabs", () => {
  test("lists other pages, newest first, without account menu pages", () => {
    const tabs = [
      tab("a", "/projects", 1),
      tab("b", "/settings", 5),
      tab("c", "/reviews?x=1", 3),
      tab("d", "/my-work", 4),
    ];
    expect(recentTabs({ tabs, activeId: "d" }).map((t) => t.id)).toEqual(["c", "a"]);
  });

  test("keeps at most the limit", () => {
    const tabs = Array.from({ length: 9 }, (_, i) => tab(`t${i}`, `/p/${i}`, i));
    expect(recentTabs({ tabs, activeId: null })).toHaveLength(RECENT_PAGES_LIMIT);
  });
});
