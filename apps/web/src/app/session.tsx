import { queryOptions, useQuery } from "@tanstack/react-query";
import { createContext, use, useState, type ReactNode } from "react";

import { CLIENT_ERROR_CODES, isApiError } from "@/api/client";
import { getMe, meQueryKey } from "@/api/me-session";
import type { DivisionRole } from "@/api/generated/model/divisionRole";
import type { Me } from "@/api/generated/model/me";
import type { TenantRole } from "@/api/generated/model/tenantRole";

export const roles = ["staff", "supervisor", "manager", "admin"] as const;
export type Role = (typeof roles)[number];

export function activeDivisionRole(me: Me | null | undefined): DivisionRole | null {
  const id = me?.active_division_id;
  if (!me || !id) return null;
  return me.memberships.find((m) => m.division_id === id)?.role ?? null;
}

export function viewRole(me: Me | null | undefined): Role | null {
  if (!me) return null;
  return me.tenant_role ?? activeDivisionRole(me);
}

const getMeWithoutObserverAbortUnderRouteGuard = () => getMe();

export const meQueryOptions = queryOptions({
  queryKey: meQueryKey(),
  queryFn: getMeWithoutObserverAbortUnderRouteGuard,
  staleTime: 5 * 60_000,
  ...(import.meta.env.DEV ? { retry: false } : {}),
});

export function isSessionUnavailable(error: unknown): boolean {
  if (!import.meta.env.DEV || !isApiError(error)) return false;
  return (
    error.status === 0 ||
    error.status === 404 ||
    (error.status >= 500 && error.code === CLIENT_ERROR_CODES.httpError)
  );
}

interface Session {
  status: "loading" | "ready" | "unavailable";
  me: Me | null;
  role: Role | null;
  tenantRole: TenantRole | null;
  activeDivisionId: string | null;
  activeDivisionRole: DivisionRole | null;
  isRolePreview: boolean;
  setPreviewRole: ((role: Role) => void) | undefined;
}

const SessionContext = createContext<Session | null>(null);

const DEV_ROLE_KEY = "palemo-dev-preview-role";

function readDevRole(): Role {
  if (!import.meta.env.DEV) return "staff";
  try {
    const value = window.sessionStorage.getItem(DEV_ROLE_KEY);
    return (roles as readonly string[]).includes(value ?? "") ? (value as Role) : "staff";
  } catch {
    return "staff";
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const meQuery = useQuery(meQueryOptions);
  const [previewRole, setPreviewRoleState] = useState<Role>(readDevRole);

  const me = meQuery.data ?? null;
  const previewActive = import.meta.env.DEV && !me && isSessionUnavailable(meQuery.error);

  const value: Session = {
    status: meQuery.isPending ? "loading" : me ? "ready" : "unavailable",
    me,
    role: me ? viewRole(me) : previewActive ? previewRole : null,
    tenantRole: me?.tenant_role ?? null,
    activeDivisionId: me?.active_division_id ?? null,
    activeDivisionRole: activeDivisionRole(me),
    isRolePreview: previewActive,
    setPreviewRole: import.meta.env.DEV
      ? (role) => {
          setPreviewRoleState(role);
          try {
            window.sessionStorage.setItem(DEV_ROLE_KEY, role);
          } catch {}
        }
      : undefined,
  };

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): Session {
  const value = use(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}
