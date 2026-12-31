import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const script = readFileSync(join(import.meta.dir, "../public/theme-init.js"), "utf8");

function boot(
  pathname: string,
  stored: Record<string, string> = {},
  { desktop = true }: { desktop?: boolean } = {},
) {
  const attributes = new Map<string, string>();
  const variables = new Map<string, string>();
  const root = {
    classList: { toggle: () => undefined },
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    style: { setProperty: (name: string, value: string) => variables.set(name, value) },
    lang: "en",
  };
  runInNewContext(script, {
    window: {
      location: { pathname },
      localStorage: { getItem: (key: string) => stored[key] ?? null },
      matchMedia: (query: string) => ({ matches: query.includes("min-width") && desktop }),
    },
    document: { documentElement: root, querySelector: () => null },
  });
  return {
    rows: variables.get("--boot-rows") ?? null,
    closedRows: variables.get("--boot-menu-rows") ?? null,
    sidebar: attributes.get("data-boot-sidebar") ?? null,
  };
}

const menu = (hint: string) => ({ "palemo-boot-shell": hint });

describe("boot skeleton menu rows", () => {
  test("adds the submenu of the area that is opened", () => {
    expect(boot("/tasks", menu("5:4:3")).rows).toBe("8");
    expect(boot("/tasks/PMS-1", menu("5:4:3")).rows).toBe("8");
    expect(boot("/audit", menu("5:4:3")).rows).toBe("9");
    expect(boot("/division", menu("5:0:3")).rows).toBe("5");
    expect(boot("/settings", menu("5:4:3")).rows).toBe("5");
  });

  test("a closed sidebar never counts submenu rows", () => {
    expect(boot("/tasks", menu("5:4:3")).closedRows).toBe("5");
  });

  test("a missing or outdated hint falls back to a usual menu", () => {
    expect(boot("/tasks").rows).toBe("8");
    expect(boot("/settings", menu("staff:01")).rows).toBe("5");
  });
});

describe("boot skeleton sidebar", () => {
  test("is open on desktop and closed on tablet until chosen", () => {
    expect(boot("/tasks").sidebar).toBe("open");
    expect(boot("/tasks", {}, { desktop: false }).sidebar).toBe("closed");
  });

  test("uses the choice of the current width", () => {
    const stored = { "palemo-sidebar": "closed", "palemo-tablet-panel": "open" };
    expect(boot("/tasks", stored).sidebar).toBe("closed");
    expect(boot("/tasks", stored, { desktop: false }).sidebar).toBe("open");
  });

  test("sign-in pages have no shell", () => {
    expect(boot("/login").sidebar).toBe(null);
  });
});
