import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const script = readFileSync(join(import.meta.dir, "../public/theme-init.js"), "utf8");

function boot(pathname: string, stored: Record<string, string> = {}) {
  const attributes = new Map<string, string>();
  const variables = new Map<string, string>();
  const root = {
    classList: { toggle: () => undefined },
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    style: {
      setProperty: (name: string, value: string) => variables.set(name, value),
    },
    lang: "en",
  };
  runInNewContext(script, {
    window: {
      location: { pathname },
      localStorage: { getItem: (key: string) => stored[key] ?? null },
      matchMedia: () => ({ matches: false }),
    },
    document: { documentElement: root, querySelector: () => null },
  });
  return {
    rows: variables.get("--boot-rows") ?? null,
    space: attributes.get("data-boot-space") ?? null,
    sidebar: attributes.get("data-boot-sidebar") ?? null,
  };
}

const menu = (hint: string) => ({ "palemo-boot-shell": hint });

describe("boot skeleton menu rows", () => {
  test("shows the rows of the space that is opened", () => {
    expect(boot("/tasks", menu("5:4:3")).rows).toBe("5");
    expect(boot("/my-kpis", menu("5:4:3")).rows).toBe("4");
    expect(boot("/admin/users", menu("5:4:3")).rows).toBe("3");
    expect(boot("/audit", menu("5:4:3")).space).toBe("console");
  });

  test("a missing or outdated hint falls back to a usual menu", () => {
    expect(boot("/tasks").rows).toBe("5");
    expect(boot("/tasks", menu("staff:01")).rows).toBe("5");
  });
});

describe("boot skeleton sidebar", () => {
  test("is open until folded, for the app and the console apart", () => {
    expect(boot("/tasks").sidebar).toBe("open");
    const stored = { "palemo-sidebar": "closed" };
    expect(boot("/tasks", stored).sidebar).toBe("closed");
    expect(boot("/admin/users", stored).sidebar).toBe("open");
  });

  test("sign-in pages have no shell", () => {
    expect(boot("/login").sidebar).toBe(null);
  });
});
