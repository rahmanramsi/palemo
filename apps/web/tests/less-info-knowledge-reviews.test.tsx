import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { ComponentType } from "react";
import { renderToReadableStream } from "react-dom/server";

import {
  getListKnowledgeQueryKey,
  getListRecentKnowledgeQueryKey,
  getListSharedKnowledgeQueryKey,
} from "../src/api/generated/endpoints/knowledge/knowledge";
import { getListMyReviewsQueryKey } from "../src/api/generated/endpoints/me/me";
import { meQueryOptions, SessionProvider } from "../src/app/session";
import { KnowledgeListPage } from "../src/features/knowledge/components/knowledge-list-page";
import { ReviewsPage } from "../src/features/reviews/components/reviews-page";
import * as relativeTime from "../src/shared/display/relative-time";
import { ShellOutlet } from "./components/shell-outlet";

const relativeTimePath = "../src/shared/display/relative-time";
const originalRelativeTime = { ...relativeTime };

beforeAll(() => {
  void mock.module(relativeTimePath, () => ({
    ...originalRelativeTime,
    RelativeTime: ({ timestamp }: { timestamp: string }) => <time>{timestamp}</time>,
  }));
});

afterAll(() => {
  void mock.module(relativeTimePath, () => originalRelativeTime);
});

const division = "11111111-1111-4111-8111-111111111111";

async function renderPage(
  path: "/knowledge/" | "/reviews/",
  component: ComponentType,
  url: string,
  seed: (client: QueryClient) => void,
): Promise<string> {
  i18n.loadAndActivate({ locale: "en", messages: {} });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(meQueryOptions.queryKey, {
    user: { id: "u1", name: "Ana" },
    tenant: { id: "t1", name: "Acme", timezone: "Asia/Jakarta" },
    tenant_role: null,
    active_division_id: division,
    memberships: [{ division_id: division, role: "supervisor" }],
    permissions: { create_knowledge: true, review_tasks: true },
  } as never);
  seed(client);
  const root = createRootRoute();
  const app = createRoute({ getParentRoute: () => root, id: "_app", component: ShellOutlet });
  const page = createRoute({
    getParentRoute: () => app,
    path,
    component,
  });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: [url] }),
    isServer: true,
  });
  await router.load();
  const errors: unknown[] = [];
  const stream = await renderToReadableStream(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <SessionProvider>
          <RouterProvider router={router as never} />
        </SessionProvider>
      </QueryClientProvider>
    </I18nProvider>,
    { onError: (error) => void errors.push(error) },
  );
  await stream.allReady;
  const html = await new Response(stream).text();
  expect(errors).toEqual([]);
  return html.replaceAll("<!-- -->", "");
}

function item(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    title: `Doc ${id}`,
    division_id: division,
    division_name: "Operations",
    author: { id: "u2", name: "Budi" },
    kind: "note",
    status: "published",
    shares_count: 0,
    open_comment_count: 0,
    created_at: "2020-03-04T00:00:00Z",
    updated_at: "2020-03-04T00:00:00Z",
    ...over,
  };
}

const page = (items: unknown[]) => ({ items, next_cursor: null, prev_cursor: null }) as never;

function knowledge({
  source,
  rows = [],
  recent,
}: {
  source?: "shared";
  rows?: unknown[];
  recent?: unknown[];
}) {
  const url = source ? `/knowledge?source=${source}` : "/knowledge";
  return renderPage("/knowledge/", KnowledgeListPage, url, (client) => {
    const key = source
      ? getListSharedKnowledgeQueryKey({ limit: 50 })
      : getListKnowledgeQueryKey({ division_id: division, limit: 50 });
    client.setQueryData([...key, "infinite"], { pages: [page(rows)], pageParams: [undefined] });
    if (recent) client.setQueryData(getListRecentKnowledgeQueryKey(), page(recent));
  });
}

const groupsOf = (html: string) =>
  [...html.matchAll(/<section[^>]*group\/list-group.*?<\/section>/gs)].map(([group]) => group);

describe("knowledge row source", () => {
  test("names the author for documents of this division", async () => {
    const html = await knowledge({ rows: [item("a")], recent: [] });
    expect(html).toContain("Doc a");
    expect(html).toContain("<bdi>Budi</bdi>");
    expect(html).not.toContain("Operations");
  });

  test("names the division for documents of another division", async () => {
    const html = await knowledge({
      source: "shared",
      rows: [item("a", { division_id: "22222222-2222-4222-8222-222222222222" })],
      recent: [],
    });
    expect(html).toContain("<bdi>Operations</bdi>");
  });
});

describe("knowledge row counts", () => {
  test("appear only above zero", async () => {
    const html = await knowledge({
      rows: [item("a"), item("b", { shares_count: 2, open_comment_count: 3 })],
      recent: [],
    });
    expect(html.match(/Division \+ \d+ more/g)).toEqual(["Division + 2 more"]);
    expect(html.match(/\d+ comments/g)).toEqual(["3 comments"]);
  });
});

describe("recently opened", () => {
  test("is absent when nothing was opened", async () => {
    const html = await knowledge({ rows: [item("a")], recent: [] });
    expect(html).toContain("Doc a");
    expect(html).not.toContain("Recently opened");
    expect(html).not.toContain("Other documents");
  });

  test("keeps the list waiting while it loads", async () => {
    const html = await knowledge({ rows: [item("a")] });
    expect(html).toContain('data-slot="skeleton"');
    expect(html).not.toContain("Doc a");
  });

  test("comes first and is not repeated under other documents", async () => {
    const groups = groupsOf(
      await knowledge({ rows: [item("a"), item("b")], recent: [item("b", { status: "draft" })] }),
    );
    expect(groups).toHaveLength(2);
    expect(groups[0]).toContain("Doc b");
    expect(groups[0]).not.toContain("Doc a");
    expect(groups[1]).toContain("Doc a");
    expect(groups[1]).not.toContain("Doc b");
  });

  test("is left out while a filter is active", async () => {
    const html = await knowledge({ source: "shared", rows: [item("a")], recent: [item("b")] });
    expect(html).toContain("Doc a");
    expect(html).not.toContain("Doc b");
  });
});

describe("review queue waiting time", () => {
  const review = (id: string, hours: number) => ({
    id,
    task_id: `t-${id}`,
    status: "pending",
    submission_no: 1,
    reviewer_scope: "supervisors",
    submitted_at: new Date(Date.now() - hours * 3_600_000).toISOString(),
    waiting_seconds: hours * 3600,
    decided_at: null,
    task: { id: `t-${id}`, title: `Task ${id}`, context: { type: "standalone" }, assignees: [] },
  });
  const queue = (hours: number, over: Record<string, unknown> = {}) =>
    renderPage("/reviews/", ReviewsPage, "/reviews", (client) => {
      client.setQueryData(
        getListMyReviewsQueryKey({ division_id: division, status: "pending" }),
        page([{ ...review("a", hours), ...over }]),
      );
    });

  test("a long wait is bold with screen reader text and no hourglass or help", async () => {
    const html = await queue(73);
    expect(html).toContain("Task a");
    expect(html.match(/font-medium text-foreground">3 days</g)).toHaveLength(2);
    expect(html).toContain('<span class="sr-only">(2 days or longer)</span>');
    expect(html).not.toContain("lucide-hourglass");
    expect(html).not.toContain("About Waiting");
  });

  test("a submission of today shows its time and no duration", async () => {
    const html = await queue(0);
    expect(html.match(/<time[^>]*>\d{1,2}:\d{2}\s?[AP]M</g)).toHaveLength(2);
    expect(html).not.toMatch(/Waiting \d/);
    expect(html).not.toContain("(2 days or longer)");
  });

  test("an unread submission has a labelled dot", async () => {
    expect(await queue(0)).not.toContain("unread-dot");
    expect(await queue(0, { unread: true })).toMatch(
      /unread-dot"[^>]*><span class="sr-only">Unread</,
    );
  });
});
