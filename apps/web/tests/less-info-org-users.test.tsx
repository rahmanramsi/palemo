import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { describe, expect, test } from "bun:test";
import type { ReactNode } from "react";

import {
  getGetTenantQueryKey,
  getListDivisionsQueryKey,
  getListTeamsQueryKey,
} from "../src/api/generated/endpoints/organization/organization";
import { getListUsersQueryKey } from "../src/api/generated/endpoints/users/users";
import type { Tenant } from "../src/api/generated/model/tenant";
import type { User } from "../src/api/generated/model/user";
import { SessionProvider } from "../src/app/session";
import { AuditRetentionSection } from "../src/features/org/components/audit-retention-section";
import { TeamsSection } from "../src/features/org/components/teams-section";
import { TimeZoneSection } from "../src/features/org/components/time-zone-section";
import { RoleText, StatusBadge, UserName } from "../src/features/users/components/user-cells";
import { UsersPage } from "../src/features/users/components/users-page";
import { renderHtml } from "./components/render";
import { ShellOutlet } from "./components/shell-outlet";

const user = {
  id: "u1",
  email: "sari@example.com",
  name: "Sari Putri",
  tenant_role: null,
  memberships: [],
  status: "active",
  locale: "en",
  division_ids: [],
  ecopa_linked: false,
  is_platform_admin: false,
  version: 1,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
} as User;

const page = (items: unknown[]) => ({ items, next_cursor: null, prev_cursor: null });

function queryClient(entries: [readonly unknown[], unknown][]) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  for (const [key, data] of entries) client.setQueryData(key, data);
  return client;
}

async function renderAt(path: string, client: QueryClient, node: ReactNode) {
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({ getParentRoute: () => root, id: "_app", component: ShellOutlet });
  const leaf = (routePath: string) =>
    createRoute({
      getParentRoute: () => app,
      path: routePath,
      validateSearch: () => ({ limit: 50 }),
      component: () => node,
    });
  const router = createRouter({
    routeTree: root.addChildren([
      app.addChildren([leaf("/admin/users"), leaf("/divisions/$divisionId")]),
    ]),
    history: createMemoryHistory({ initialEntries: [`${path}?limit=50`] }),
  });
  await router.load();
  return renderHtml(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <RouterProvider router={router as never} />
      </SessionProvider>
    </QueryClientProvider>,
  );
}

function renderTenant(node: ReactNode, timezone: string) {
  const tenant = {
    id: "t1",
    name: "Org",
    timezone,
    audit_retention_days: 365,
    version: 1,
  } as Tenant;
  return renderHtml(
    <QueryClientProvider client={queryClient([[getGetTenantQueryKey(), tenant]])}>
      {node}
    </QueryClientProvider>,
  );
}

describe("users list cells", () => {
  test("active status is for screen readers, deactivated is a badge", () => {
    expect(renderHtml(<StatusBadge user={user} />)).toBe('<span class="sr-only">Active</span>');
    const disabled = renderHtml(<StatusBadge user={{ ...user, status: "disabled" }} />);
    expect(disabled).toContain("Deactivated");
    expect(disabled).not.toContain("sr-only");
  });

  test("a missing organization role is for screen readers, roles stay visible", () => {
    expect(renderHtml(<RoleText user={user} />)).toBe(
      '<span class="sr-only">No organization role</span>',
    );
    expect(renderHtml(<RoleText user={{ ...user, tenant_role: "manager" }} />)).toBe("Manager");
  });

  test("platform admin stays visible without an organization role", () => {
    const html = renderHtml(<RoleText user={{ ...user, is_platform_admin: true }} />);
    expect(html).toContain('<span class="text-xs text-muted-foreground">Platform admin</span>');
    expect(html).toContain('<span class="sr-only">No organization role</span>');
  });

  test("the name has no initials and keeps its marks", () => {
    const html = renderHtml(<UserName user={{ ...user, ecopa_linked: true }} isSelf />);
    expect(html).toContain("Sari Putri");
    expect(html).not.toContain(">SP<");
    expect(html).toContain("You");
    expect(html).toContain("Linked to Ecopa");
  });
});

describe("users cards", () => {
  const render = async (row: User) => {
    const client = queryClient([
      [getListUsersQueryKey({ limit: 50 }), page([row])],
      [getListDivisionsQueryKey({ limit: 100 }), page([])],
    ]);
    const html = await renderAt("/admin/users", client, <UsersPage />);
    return html.slice(html.indexOf("<ul"));
  };

  test("the role line takes no space when everything is normal", async () => {
    expect(await render(user)).toContain(
      '<p class="sr-only"><span class="sr-only">No organization role</span></p>',
    );
  });

  test("the role line shows a role, platform admin or a deactivated account", async () => {
    for (const row of [
      { ...user, tenant_role: "admin" },
      { ...user, is_platform_admin: true },
      { ...user, status: "disabled" },
    ] as User[])
      expect(await render(row)).not.toContain('<p class="sr-only">');
  });
});

describe("organization settings summary", () => {
  test("a known zone shows only its readable name", () => {
    const html = renderTenant(<TimeZoneSection />, "Asia/Jakarta");
    expect(html).toContain("WIB (UTC+7), Western Indonesia");
    expect(html).not.toContain("Asia/Jakarta");
    expect(html).toContain('<dt class="sr-only">Organization time zone</dt>');
  });

  test("a zone without a readable name shows its id", () => {
    expect(renderTenant(<TimeZoneSection />, "Europe/Paris")).toContain("Europe/Paris</dd>");
  });

  test("the retention label is for screen readers", () => {
    const html = renderTenant(<AuditRetentionSection />, "Asia/Jakarta");
    expect(html).toContain('<dt class="sr-only">Retention period</dt>');
    expect(html).toContain("365 days");
  });
});

describe("division teams", () => {
  const client = () =>
    queryClient([
      [
        getListTeamsQueryKey({ division_id: "d1", limit: 50 }),
        page([{ id: "t1", division_id: "d1", name: "Alpha", member_count: 4 }]),
      ],
    ]);
  const render = (props: { canManage: boolean; reserveActions?: boolean }) =>
    renderAt(
      "/divisions/d1",
      client(),
      <TeamsSection divisionId="d1" search={{ limit: 50 }} {...props} />,
    );

  test("the heading is for screen readers and still names the section", async () => {
    const html = await render({ canManage: true });
    expect(html).toContain('aria-labelledby="division-teams-heading"');
    expect(html).toContain('<h2 id="division-teams-heading" class="sr-only">Teams</h2>');
    expect(html).toContain("Create team");
  });

  test("the create button keeps its place only while access loads", async () => {
    expect(await render({ canManage: false })).not.toContain("w-32");
    expect(await render({ canManage: false, reserveActions: true })).toContain("w-32");
  });

  test("the table cell is a number and the phone card keeps the unit", async () => {
    const html = await render({ canManage: false });
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    expect(table).toMatch(/<td[^>]*><span[^>]*>4<\/span><\/td>/);
    expect(table).not.toContain("4 members");
    expect(html.slice(html.indexOf("</table>"))).toContain("4 members");
  });
});
