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
import { expect, test } from "bun:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { SessionProvider } from "../src/app/session";
import { ListReader, type ListReaderProps } from "../src/shared/list-reader/list-reader";
import { ListRow, RowAvatar } from "../src/shared/list-reader/list-row";
import { ReaderBody, ReaderHeader, ReaderTitle } from "../src/shared/list-reader/reader-parts";
import type { RowLink } from "../src/shared/list-reader/types";

type Item = { id: string; name: string };
const items: Item[] = [
  { id: "a", name: "First" },
  { id: "b", name: "Second" },
  { id: "c", name: "Not available" },
];

const noteLink = (note?: string) => ({ to: "/inbox", search: { note } }) as unknown as RowLink;

async function render(node: ReactNode): Promise<string> {
  i18n.loadAndActivate({ locale: "en", messages: {} });
  const root = createRootRoute();
  const inbox = createRoute({
    getParentRoute: () => root,
    path: "/inbox",
    validateSearch: (search: Record<string, unknown>) => search,
    component: () => node,
  });
  const router = createRouter({
    routeTree: root.addChildren([inbox]),
    history: createMemoryHistory({ initialEntries: ["/inbox"] }),
  });
  await router.load();
  return renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <SessionProvider>
          <RouterProvider router={router as never} />
        </SessionProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
}

function list(patch: Partial<ListReaderProps<Item>> = {}) {
  return (
    <ListReader<Item>
      name="test"
      listLabel="Notifications"
      readerLabel="Notification"
      groups={[{ id: "all", items }]}
      getKey={(item) => item.id}
      linkTo={(item) => (item.id === "c" ? null : noteLink(item.id))}
      renderRow={(item) => (
        <ListRow lead={<RowAvatar name={item.name} />} title={item.name} unread={item.id === "a"} />
      )}
      selectedKey={null}
      closeTo={noteLink()}
      query={{ isPending: false, error: null, refetch: () => {} }}
      empty={<p>Nothing here</p>}
      errorTitle="Notifications couldn’t be loaded"
      {...patch}
    >
      <ReaderHeader />
      <ReaderBody>
        <ReaderTitle>Second</ReaderTitle>
      </ReaderBody>
    </ListReader>
  );
}

const rowTag = (html: string, key: string) =>
  html.match(new RegExp(`<a[^>]*data-list-key="${key}"[^>]*>`))?.[0] ?? "";

test("rows are real links and one of them is in the tab order", async () => {
  const html = await render(list());
  expect(rowTag(html, "a")).toContain('href="/inbox?note=a"');
  expect(rowTag(html, "a")).toContain('tabindex="0"');
  expect(rowTag(html, "b")).toContain('tabindex="-1"');
  expect(html.match(/Unread/g)).toHaveLength(1);
  expect(html).not.toContain("data-reader-title");
});

test("an unavailable row has no link", async () => {
  expect(rowTag(await render(list()), "c")).toBe("");
});

test("the selected row is marked and its position is shown", async () => {
  const html = await render(list({ selectedKey: "b" }));
  expect(rowTag(html, "b")).toContain('aria-current="true"');
  expect(rowTag(html, "b")).toContain('tabindex="0"');
  expect(html).toContain("2 of 2");
  expect(html).toMatch(
    /data-reader-step="next"[^>]*aria-disabled="true"|aria-disabled="true"[^>]*data-reader-step="next"/,
  );
});

test("an open item stays when it is not in the list", async () => {
  const html = await render(list({ selectedKey: "z" }));
  expect(html).toContain("data-reader-title");
  expect(html).not.toContain("aria-current");
});

test("loading, empty and error replace the rows, but an error keeps loaded rows", async () => {
  const none = [{ id: "all", items: [] }];
  const refetch = () => {};
  const error = new Error("down");
  expect(await render(list({ query: { isPending: true, error: null, refetch } }))).not.toContain(
    "Nothing here",
  );
  expect(await render(list({ groups: none }))).toContain("Nothing here");
  const failed = await render(list({ groups: none, query: { isPending: false, error, refetch } }));
  expect(failed).toContain("Notifications couldn’t be loaded");
  expect(failed).not.toContain("Nothing here");
  const stale = await render(list({ query: { isPending: false, error, refetch } }));
  expect(stale).toContain('data-list-key="a"');
});
