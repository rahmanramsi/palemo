import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, test } from "bun:test";
import type { ReactNode } from "react";

import type { Me } from "../src/api/generated/model/me";
import { meQueryKey } from "../src/api/me-session";
import { SessionProvider } from "../src/app/session";
import { PersonTime } from "../src/shared/display/person-time";
import { formatMoment } from "../src/shared/lib/format";
import { renderHtml } from "./components/render";

const me = {
  user: { id: "user-1" },
  tenant: { timezone: "Asia/Jakarta" },
  tenant_role: null,
  active_division_id: "division-1",
  memberships: [{ division_id: "division-1", role: "staff" }],
} as unknown as Me;

function renderInApp(node: ReactNode): string {
  const queryClient = new QueryClient();
  queryClient.setQueryData(meQueryKey(), me);
  return renderHtml(
    <QueryClientProvider client={queryClient}>
      <SessionProvider>{node}</SessionProvider>
    </QueryClientProvider>,
  );
}

const textOf = (html: string) => html.replace(/<[^>]+>/g, "");
const visibleTextOf = (html: string) =>
  textOf(html.replace(/<(\w+)[^>]*class="sr-only"[^>]*>[^<]*<\/\1>/g, ""));
const spokenTextOf = (html: string) =>
  textOf(
    html.replace(/<(\w+)[^>]*aria-hidden="true"[^>]*>[^<]*(<span[^>]*>[^<]*<\/span>)?<\/\1>/g, ""),
  );

const at = "2020-03-09T08:42:00Z";

describe("formatMoment", () => {
  const now = new Date("2026-03-10T03:00:00Z");
  const id = (timestamp: string) => formatMoment("id", timestamp, "Asia/Jakarta", now);

  test("names today and yesterday in the organization's time zone", () => {
    expect(id("2026-03-10T01:10:00Z")).toBe("Hari ini 08.10");
    expect(id("2026-03-09T16:59:00Z")).toBe("Kemarin 23.59");
    expect(id("2026-03-09T17:01:00Z")).toBe("Hari ini 00.01");
  });

  test("shows the date, with the year only when it differs", () => {
    expect(id("2026-03-05T08:42:00Z")).toBe("5 Mar 15.42");
    expect(id("2025-03-09T08:42:00Z")).toBe("9 Mar 2025 15.42");
    expect(id("2026-03-11T08:42:00Z")).toBe("11 Mar 15.42");
  });

  test("keeps text that is not a timestamp", () => {
    expect(id("unknown")).toBe("unknown");
  });
});

describe("PersonTime", () => {
  test("shows one name, one middle dot and one time", () => {
    const html = renderInApp(<PersonTime name="Bagas Prakoso" at={at} />);
    const shown = visibleTextOf(html);
    expect(shown.startsWith("Bagas Prakoso·Mar 9, 2020")).toBe(true);
    expect(shown.split("·").length).toBe(2);
    expect(html).toContain(`dateTime="${at}"`);
  });

  test("is announced as name, time without the dot", () => {
    for (const avatar of [false, true]) {
      const spoken = spokenTextOf(renderInApp(<PersonTime name="Intan" at={at} avatar={avatar} />));
      expect(spoken.startsWith("Intan, Mar 9, 2020")).toBe(true);
      expect(spoken).not.toContain("·");
    }
  });

  test("an avatar replaces the written name and the dot", () => {
    const shown = visibleTextOf(renderInApp(<PersonTime name="Intan Sari" at={at} avatar />));
    expect(shown.startsWith("ISMar 9, 2020")).toBe(true);
  });

  test("leaves out what is missing", () => {
    expect(textOf(renderInApp(<PersonTime name="Intan" />))).toBe("Intan");
    expect(textOf(renderInApp(<PersonTime name={null} at={at} />))).toMatch(/^Mar 9, 2020/);
    expect(renderInApp(<PersonTime name={null} at={null} />)).toBe("");
  });
});
