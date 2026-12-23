import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const script = readFileSync(join(import.meta.dir, "../public/theme-init.js"), "utf8");

function bootPanel(pathname: string, bootShell: string | null): string | null {
  const attributes = new Map<string, string>();
  const root = {
    classList: { toggle: () => undefined },
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    lang: "en",
  };
  const storage: Record<string, string | null> = { "palemo-boot-shell": bootShell };
  runInNewContext(script, {
    window: {
      location: { pathname },
      localStorage: { getItem: (key: string) => storage[key] ?? null },
      matchMedia: () => ({ matches: false }),
    },
    document: { documentElement: root, querySelector: () => null },
  });
  return attributes.get("data-boot-panel") ?? null;
}

describe("boot skeleton panel", () => {
  test("Organization pages draw the Organization panel, not the Work panel", () => {
    expect(bootPanel("/org", "admin:11")).toBe("org");
    expect(bootPanel("/overview", "manager:11")).toBe("org");
    expect(bootPanel("/division", "admin:11")).toBe("org");
    expect(bootPanel("/platform", "admin:10")).toBe("org");
  });

  test("work pages draw the Work panel", () => {
    expect(bootPanel("/tasks", "staff:01")).toBe("work");
    expect(bootPanel("/inbox", "admin:11")).toBe("work");
    expect(bootPanel("/projects/abc", null)).toBe("work");
  });

  test("other pages and viewers without the space draw no panel", () => {
    expect(bootPanel("/division", "staff:01")).toBe(null);
    expect(bootPanel("/settings", "admin:11")).toBe(null);
    expect(bootPanel("/tasks", "admin:10")).toBe(null);
    expect(bootPanel("/platform", "manager:11")).toBe(null);
  });
});
