import { apiFetch } from "@/api/client";
import type { Me } from "@/api/generated/model/me";
import type { MeUpdate } from "@/api/generated/model/meUpdate";

const meUrl = "/api/v1/me";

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
