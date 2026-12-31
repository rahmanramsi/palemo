import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { describe, expect, test } from "bun:test";
import type { ReactNode } from "react";

import type { Me } from "../src/api/generated/model/me";
import { meQueryKey } from "../src/api/me-session";
import { SessionProvider } from "../src/app/session";
import { ReadingGuide } from "../src/features/objectives/components/reading-guide";
import { PeopleSection } from "../src/shared/detail/people-section";
import { DueDate } from "../src/shared/display/due-date";
import { ProgressBar } from "../src/shared/display/progress-bar";
import { renderHtml } from "./components/render";

const DIVISION = "division-1";
const me = {
  user: { id: "user-1" },
  tenant: { timezone: "Asia/Jakarta" },
  tenant_role: null,
  active_division_id: DIVISION,
  memberships: [{ division_id: DIVISION, role: "staff" }],
} as unknown as Me;

function renderInApp(node: ReactNode): string {
  const queryClient = new QueryClient();
  queryClient.setQueryData(meQueryKey(), me);
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  return renderHtml(
    <QueryClientProvider client={queryClient}>
      <RouterContextProvider router={router as never}>
        <SessionProvider>{node}</SessionProvider>
      </RouterContextProvider>
    </QueryClientProvider>,
  );
}

const count = (html: string, part: string) => html.split(part).length - 1;

describe("progress bar", () => {
  test("without a value the track is not drawn but stays in the accessibility tree", () => {
    const html = renderInApp(<ProgressBar value={null} label="Achievement" />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Achievement"');
    expect(html).not.toContain("aria-valuenow");
    expect(html).toContain("h-2 ");
    expect(html).toContain("bg-transparent");
    expect(html).not.toContain("bg-muted");
    expect(html).toContain("–");
  });

  test("zero is a value and draws the track", () => {
    const html = renderInApp(<ProgressBar value={0} label="Achievement" />);
    expect(html).toContain("bg-muted");
    expect(html).not.toContain("bg-transparent");
    expect(html).toContain('aria-valuenow="0"');
  });
});

describe("progress bar in a labelled fact", () => {
  test("the dash starts the row only without a value", () => {
    const empty = renderInApp(<ProgressBar emptyAtStart value={null} label="Achievement" />);
    expect(empty).toContain("flex-row-reverse");
    expect(empty).not.toContain("text-right");
    expect(empty).toContain('role="progressbar"');
    const filled = renderInApp(<ProgressBar emptyAtStart value={40} label="Achievement" />);
    expect(filled).not.toContain("flex-row-reverse");
    expect(filled).toContain("text-right");
  });
});

describe("reading guide", () => {
  test("is an icon with the full accessible name", () => {
    const html = renderInApp(<ReadingGuide topics={["achievement"]} className="ms-auto" />);
    expect(html).toContain('aria-label="How to read"');
    expect(html).not.toContain(">How to read<");
    expect(html).toContain("after:-inset-3");
    expect(html).toContain("ms-auto");
  });
});

describe("due date", () => {
  test("shows the date without a calendar icon", () => {
    const html = renderInApp(<DueDate dueDate="2999-01-05" label={false} />);
    expect(html).toContain('dateTime="2999-01-05"');
    expect(html).not.toContain("<svg");
  });

  test("shows how late the date is as text without an icon", () => {
    const html = renderInApp(<DueDate dueDate="2020-01-05" />);
    expect(html).toContain("Overdue by");
    expect(html).toContain("text-status-late");
    expect(count(html, "<svg")).toBe(0);
  });
});

describe("people section", () => {
  const rina = { id: "1", name: "Rina" };
  const budi = { id: "2", name: "Budi" };
  const manage = () => undefined;

  test("shows both groups when both are filled", () => {
    const html = renderInApp(<PeopleSection id="people" members={[rina]} reviewers={[budi]} />);
    expect(html).toContain(">Members</h3>");
    expect(html).toContain(">Reviewers</h3>");
    expect(html).not.toContain("<button");
  });

  test("hides only the empty group", () => {
    const members = renderInApp(<PeopleSection id="people" members={[rina]} reviewers={[]} />);
    expect(members).toContain(">Members</h3>");
    expect(members).not.toContain(">Reviewers</h3>");
    const reviewers = renderInApp(<PeopleSection id="people" members={[]} reviewers={[budi]} />);
    expect(reviewers).not.toContain(">Members</h3>");
    expect(reviewers).toContain("Budi");
  });

  test("is absent when empty and the user cannot manage", () => {
    expect(renderInApp(<PeopleSection id="people" members={[]} reviewers={[]} />)).toBe("");
  });

  test("keeps the title and a short Manage button when empty and manageable", () => {
    const html = renderInApp(
      <PeopleSection
        id="people"
        members={[]}
        reviewers={[]}

        onManage={manage}
      />,
    );
    expect(html).toContain("Members and reviewers</h2>");
    expect(html).toContain('aria-label="Manage members and reviewers"');
    expect(html).toMatch(/<\/svg>Manage<\/button>/);
    expect(html).not.toContain("<h3");
  });
});
