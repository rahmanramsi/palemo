import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { describe, expect, test } from "bun:test";
import type { ReactNode } from "react";

import type { NotificationGroup } from "../src/api/generated/model/notificationGroup";
import { SessionProvider } from "../src/app/session";
import { InboxRow } from "../src/features/collaboration/components/inbox-row";
import { SecretFlag } from "../src/features/ecopa/components/integration-status";
import { FilterBar } from "../src/shared/data-table/filter-bar";
import { FieldErrorMessage } from "../src/shared/forms/field-error-message";
import { renderHtml } from "./components/render";

const noop = () => undefined;
const words = (html: string) => html.replace(/<[^>]*>/gu, "\n");

async function renderRouted(node: ReactNode) {
  const root = createRootRoute({ component: () => node });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/tasks/$taskId" }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  return renderHtml(
    <QueryClientProvider client={new QueryClient()}>
      <SessionProvider>
        <RouterProvider router={router as never} />
      </SessionProvider>
    </QueryClientProvider>,
  );
}

const group = (patch: Partial<NotificationGroup> = {}) =>
  ({
    subject_type: "task",
    subject_id: "t1",
    task: { id: "t1", key: "OPE-7", title: "Label the shelves", status: "in_progress" },
    kpi: null,
    division: null,
    latest: {
      id: "n1",
      kind: "mentioned",
      actor: { id: "u1", name: "Rina Kartikasari" },
      created_at: "2026-12-01T03:00:00Z",
    },
    unread_count: 1,
    total_count: 3,
    received_at: "2026-12-01T03:00:00Z",
    archived_at: null,
    returned_from_snooze_at: null,
    snoozed_updates: null,
    ...patch,
  }) as unknown as NotificationGroup;

const row = (value: NotificationGroup) =>
  renderRouted(
    <InboxRow
      group={value}
      tab="active"
      onAction={noop}
      onPickDate={noop}
      onSnoozed={noop}
      onUnfollow={noop}
      onOpen={noop}
    />,
  );

describe("error line space", () => {
  test("the empty and the filled line share the reserved height", () => {
    const empty = renderHtml(<FieldErrorMessage messages={[]} reserve />);
    const filled = renderHtml(<FieldErrorMessage messages={["Enter a name"]} reserve />);
    expect(empty).toContain("min-h-5");
    expect(empty).toContain('aria-hidden="true"');
    expect(filled).toContain("min-h-5");
  });

  test("nothing is rendered without reserved space", () => {
    expect(renderHtml(<FieldErrorMessage messages={[]} />)).toBe("");
  });
});

describe("filter bar", () => {
  const bar = (active: boolean, chips?: ReactNode) =>
    renderHtml(
      <FilterBar
        label="Filter users"
        fields={[{ key: "role", active, width: "w-40", control: () => <span>Role</span> }]}
        chips={chips}
        onClear={noop}
      />,
    );
  const clearButton = (html: string) =>
    /<button(?:(?!<button).)*Clear filters/su.exec(html)?.[0] ?? "";

  test("Clear filters stays in place and is disabled when no filter is active", () => {
    expect(clearButton(bar(false))).toContain('disabled=""');
    expect(clearButton(bar(true))).toContain("Clear filters");
    expect(clearButton(bar(true))).not.toContain('disabled=""');
  });

  test("a chip counts as an active filter", () => {
    expect(clearButton(bar(false, <span>User</span>))).not.toContain('disabled=""');
  });
});

describe("inbox row", () => {
  test("a task opens its own page", async () => {
    expect(await row(group())).toContain('href="/tasks/t1');
  });

  test("the text has at most one middle dot and keeps the person for screen readers", async () => {
    const html = await row(group());
    expect(html.split("·").length - 1).toBeLessThanOrEqual(1);
    expect(words(html)).toContain("Rina Kartikasari");
    expect(words(html)).toContain("+2");
  });

  const withLatest = (patch: object) => {
    const base = group();
    return { ...base, latest: { ...base.latest, ...patch } } as NotificationGroup;
  };

  test("the review note is one line of plain text under the row", async () => {
    const html = await row(
      withLatest({ kind: "review_rejected", note_excerpt: "Angka <b>tidak</b> cocok" }),
    );
    expect(html).toContain('data-slot="inbox-note"');
    expect(html).toContain("Angka &lt;b&gt;tidak&lt;/b&gt; cocok");
  });

  test("without a note no line is drawn", async () => {
    expect(await row(withLatest({ note_excerpt: null }))).not.toContain("inbox-note");
    expect(await row(group())).not.toContain("inbox-note");
  });

  test("a row that came back from a snooze shows no note", async () => {
    const returned = {
      ...withLatest({ kind: "review_approved", note_excerpt: "Rapi" }),
      returned_from_snooze_at: "2026-12-02T03:00:00Z",
    };
    expect(await row(returned)).not.toContain("inbox-note");
  });

  test("a single notification shows no count", async () => {
    expect(words(await row(group({ total_count: 1 })))).not.toMatch(/\+\d/u);
  });
});

test("a secret shows its state as text", () => {
  expect(renderHtml(<SecretFlag set />)).toBe("<span>Set</span>");
  expect(words(renderHtml(<SecretFlag set={false} />))).toContain("Not set");
});
