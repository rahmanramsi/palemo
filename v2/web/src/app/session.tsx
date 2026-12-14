import { queryOptions, useQuery } from "@tanstack/react-query";
import { createContext, use, useState, type ReactNode } from "react";

import { CLIENT_ERROR_CODES, isApiError } from "@/api/client";
import { getMe, meQueryKey } from "@/api/me-session";
import type { Me } from "@/api/generated/model/me";
import type { Role } from "@/api/generated/model/role";

export const roles = ["staff", "supervisor", "manager", "admin"] as const satisfies readonly Role[];

/**
 * `GET /me`, read once at app start (PLAN §3) by the `/_app` route guard and shared through the
 * Query cache. Login sets it (`setQueryData`), PATCH /me updates it, logout clears the cache.
 * Source of truth for role, permissions (display only), locale, theme and the tenant tone.
 */
export const meQueryOptions = queryOptions({
  queryKey: meQueryKey(),
  // No abort signal: the route guard awaits this fetch, and an observer unmounting (StrictMode,
  // fast navigation) must not cancel it underneath the guard (CancelledError).
  queryFn: () => getMe(),
  staleTime: 5 * 60_000,
  // Dev builds: fail fast so the role preview appears at once when the API isn't running.
  ...(import.meta.env.DEV ? { retry: false } : {}),
});

/**
 * Dev builds only: `/me` is unavailable because the API isn't running or doesn't serve it yet
 * (network error, 404, or a proxy error without a problem body). Never true in production.
 */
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
  /** Role for navigation display only. Authorization always happens on the server. */
  role: Role | null;
  /** True when `role` comes from the dev-only preview switcher instead of `/me`. */
  isRolePreview: boolean;
  /** Dev builds only (undefined in production). */
  setPreviewRole: ((role: Role) => void) | undefined;
}

const SessionContext = createContext<Session | null>(null);

const DEV_ROLE_KEY = "palemo-dev-preview-role";

function readDevRole(): Role {
  // Statically false in production, so the key and storage access are dropped from the bundle.
  if (!import.meta.env.DEV) return "staff";
  try {
    const value = window.sessionStorage.getItem(DEV_ROLE_KEY);
    return (roles as readonly string[]).includes(value ?? "") ? (value as Role) : "staff";
  } catch {
    return "staff";
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  // Shares the cache entry with the /_app guard (one request). On /login a 401 here is expected.
  const meQuery = useQuery(meQueryOptions);
  const [previewRole, setPreviewRoleState] = useState<Role>(readDevRole);

  const me = meQuery.data ?? null;
  // Dev-only role preview while /me is unavailable (no API). A 401 still goes to /login. The whole
  // branch is removed from production builds because import.meta.env.DEV is statically false.
  const previewActive = import.meta.env.DEV && !me && isSessionUnavailable(meQuery.error);

  const value: Session = {
    status: meQuery.isPending ? "loading" : me ? "ready" : "unavailable",
    me,
    role: me?.role ?? (previewActive ? previewRole : null),
    isRolePreview: previewActive,
    setPreviewRole: import.meta.env.DEV
      ? (role) => {
          setPreviewRoleState(role);
          try {
            window.sessionStorage.setItem(DEV_ROLE_KEY, role);
          } catch {
            // ignore
          }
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
