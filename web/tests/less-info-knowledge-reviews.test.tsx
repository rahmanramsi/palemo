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
  const app = createRoute({ getParentRoute: () => root, id: "_app" });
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
  const url = source ? `/knowledge?limit=25&source=${source}` : "/knowledge?limit=25";
  return renderPage("/knowledge/", KnowledgeListPage, url, (client) => {
    client.setQueryData(
      source
        ? getListSharedKnowledgeQueryKey({ limit: 25 })
        : getListKnowledgeQueryKey({ division_id: division, limit: 25 }),
      page(rows),
    );
    if (recent) client.setQueryData(getListRecentKnowledgeQueryKey(), page(recent));
  });
}

const recentSection = (html: string) =>
  /<section[^>]*data-slot="knowledge-recent".*?<\/section>/s.exec(html)?.[0];

describe("knowledge list division", () => {
  test("is not repeated in the table or cards for this division", async () => {
    const html = await knowledge({ rows: [item("a")], recent: [] });
    expect(html).toContain("Doc a");
    expect(html).toContain("Budi");
    expect(html).toMatch(/<th[^>]*>.*?Created by/s);
    expect(html).not.toContain("Operations");
    expect(html).not.toMatch(/<th[^>]*>(<[^>]+>)*Division</);
  });

  test("shows in the table and cards for documents shared with me", async () => {
    const html = await knowledge({
      source: "shared",
      rows: [item("a", { shares_count: 1 })],
      recent: [],
    });
    expect(html).toMatch(/<th[^>]*>(<[^>]+>)*Division</);
    expect(html.match(/Operations/g)).toHaveLength(2);
    expect(html).toContain("Operations · ");
  });
});

describe("knowledge list sharing", () => {
  test("division only is screen reader text and wider sharing is visible", async () => {
    const html = await knowledge({
      rows: [item("a"), item("b", { shares_count: 2 })],
      recent: [],
    });
    expect(html.match(/<span class="sr-only">Division only<\/span>/g)).toHaveLength(2);
    expect(html.match(/Division only/g)).toHaveLength(2);
    expect(html.match(/<span class="whitespace-nowrap">Division \+ 2 more<\/span>/g)).toHaveLength(
      2,
    );
  });
});

describe("recently opened", () => {
  test("is absent when nothing was opened", async () => {
    const html = await knowledge({ rows: [item("a")], recent: [] });
    expect(html).toContain("Doc a");
    expect(recentSection(html)).toBeUndefined();
  });

  test("keeps its space while loading", async () => {
    expect(recentSection(await knowledge({}))).toContain('data-slot="skeleton"');
  });

  test("shows the title and Draft without the updated date", async () => {
    const published = recentSection(await knowledge({ recent: [item("a")] }));
    expect(published).toContain("Doc a");
    expect(published).not.toContain("Draft");
    expect(published).not.toContain("<time");
    expect(published).not.toContain("2020");
    const draft = recentSection(await knowledge({ recent: [item("b", { status: "draft" })] }));
    expect(draft).toContain("Draft");
    expect(draft).not.toContain("2020");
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
  const queue = (hours: number) =>
    renderPage("/reviews/", ReviewsPage, "/reviews", (client) => {
      client.setQueryData(
        getListMyReviewsQueryKey({ division_id: division, status: "pending" }),
        page([review("a", hours)]),
      );
    });

  test("a long wait is bold with screen reader text and no hourglass or help", async () => {
    const html = await queue(73);
    expect(html).toContain("Task a");
    expect(html.match(/font-medium text-foreground">(Waiting )?3 days/g)).toHaveLength(2);
    expect(html).toContain('<span class="sr-only">(2 days or longer)</span>');
    expect(html).not.toContain("lucide-hourglass");
    expect(html).not.toContain("About Waiting");
  });

  test("a short wait shows plain time", async () => {
    const html = await queue(5);
    expect(html.match(/tabular-nums">(Waiting )?5 hours/g)).toHaveLength(2);
    expect(html).not.toContain("(2 days or longer)");
  });
});
