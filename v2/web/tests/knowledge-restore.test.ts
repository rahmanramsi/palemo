import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";

import type { KnowledgeDetail } from "../src/api/generated/model/knowledgeDetail";
import { restoreKnowledgeVersion } from "../src/features/knowledge/versions";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const ID = "00000000-0000-7000-8000-000000000001";
const VERSION_ID = "00000000-0000-7000-8000-000000000002";
const session = { id: ID, version: 4, working_copy: { sha256: "same" } } as KnowledgeDetail;

function server(latest: object) {
  const restores: { ifMatch: string | null; key: string | null }[] = [];
  globalThis.fetch = (async (_: unknown, init: RequestInit = {}) => {
    if ((init.method ?? "GET") !== "POST") return Response.json(latest);
    const headers = new Headers(init.headers);
    restores.push({ ifMatch: headers.get("If-Match"), key: headers.get("Idempotency-Key") });
    if (headers.get("If-Match") === '"5"') return Response.json({ ...latest, version: 6 });
    return Response.json(
      { type: "about:blank", title: "Precondition Failed", status: 412, code: "version_mismatch" },
      { status: 412, headers: { "Content-Type": "application/problem+json" } },
    );
  }) as typeof fetch;
  return restores;
}

describe("restoring while the last session closes", () => {
  test("goes on when only the version number moved", async () => {
    const restores = server({ id: ID, version: 5, document: { sha256: "same" } });
    const next = await restoreKnowledgeVersion(new QueryClient(), session, VERSION_ID, "first");
    expect(next.version).toBe(6);
    expect(restores.map((restore) => restore.ifMatch)).toEqual(['"4"', '"5"']);
    expect(restores[0]?.key).toBe("first");
    expect(restores[1]?.key).not.toBe("first");
  });

  test("stops when someone changed the text", async () => {
    const restores = server({ id: ID, version: 5, document: { sha256: "other" } });
    const restoring = restoreKnowledgeVersion(new QueryClient(), session, VERSION_ID, "first");
    await expect(restoring).rejects.toMatchObject({ status: 412 });
    expect(restores).toHaveLength(1);
  });
});
