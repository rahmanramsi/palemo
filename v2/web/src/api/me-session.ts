// The two `/me` calls the app shell needs at start-up (GET for the session, PATCH for the
// locale/theme preferences), kept out of the generated `endpoints/me/me.ts` on purpose: a module
// imported by the entry keeps *every* export any chunk uses in the initial bundle, so importing the
// generated Me module here would pull the My work / Reviews query hooks into it (bundle budget).
// Same URLs, methods, query key and types as the generated client (contract: GET/PATCH /me).
import { apiFetch } from "@/api/client";
import type { Me } from "@/api/generated/model/me";
import type { MeUpdate } from "@/api/generated/model/meUpdate";

const meUrl = "/api/v1/me";

/** Equal to the generated `getGetMeQueryKey()`: both read and write the same cache entry. */
export const meQueryKey = () => [meUrl] as const;

export function getMe(): Promise<Me> {
  return apiFetch<Me>(meUrl, { method: "GET" });
}

export function updateMe(data: MeUpdate): Promise<Me> {
  return apiFetch<Me>(meUrl, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}
