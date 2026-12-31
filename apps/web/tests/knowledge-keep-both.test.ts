import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";

import { keepServerText } from "../src/features/knowledge/document/document-api";
import { createTextLock } from "../src/features/knowledge/document/text-lock";
import { settledWithin } from "../src/features/knowledge/document/waiting-pictures";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const ID = "00000000-0000-7000-8000-000000000001";

type Answer = { status: number; code: string } | "created";

function server(answers: Answer[], workingCopy: object | null = { sha256: "theirs" }) {
  const created: { ifMatch: string | null; key: string | null; body: unknown }[] = [];
  let version = 5;
  const item = () => ({ id: ID, version, working_copy: workingCopy });
  globalThis.fetch = (async (_: unknown, init: RequestInit = {}) => {
    if ((init.method ?? "GET") !== "POST") return Response.json(item());
    const headers = new Headers(init.headers);
    created.push({
      ifMatch: headers.get("If-Match"),
      key: headers.get("Idempotency-Key"),
      body: JSON.parse(String(init.body)),
    });
    version += 1;
    const answer = answers.shift() ?? "created";
    if (answer === "created") return Response.json({ ...item(), working_copy: null });
    return Response.json(
      { type: "about:blank", title: "Problem", ...answer },
      { status: answer.status, headers: { "Content-Type": "application/problem+json" } },
    );
  }) as typeof fetch;
  return created;
}

const mismatch: Answer = { status: 412, code: "version_mismatch" };

describe("keeping the server text before overwriting it", () => {
  test("makes an unnamed version from the latest item", async () => {
    const created = server([]);
    const kept = await keepServerText(new QueryClient(), ID);
    expect(kept.version).toBe(6);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ ifMatch: '"5"', body: {} });
    expect(created[0]?.key).toBeTruthy();
  });

  test("makes nothing when the text already is a version", async () => {
    const created = server([], null);
    expect((await keepServerText(new QueryClient(), ID)).version).toBe(5);
    expect(created).toHaveLength(0);
  });

  test("takes nothing_to_version as safe", async () => {
    server([{ status: 422, code: "nothing_to_version" }]);
    expect((await keepServerText(new QueryClient(), ID)).version).toBe(5);
  });

  test("tries again with the new version and a new key", async () => {
    const created = server([mismatch]);
    await keepServerText(new QueryClient(), ID);
    expect(created.map((entry) => entry.ifMatch)).toEqual(['"5"', '"6"']);
    expect(created[0]?.key).not.toBe(created[1]?.key);
  });

  test("stops after three mismatches", async () => {
    const created = server([mismatch, mismatch, mismatch]);
    await expect(keepServerText(new QueryClient(), ID)).rejects.toMatchObject({ status: 412 });
    expect(created).toHaveLength(3);
  });

  test("passes on any other failure", async () => {
    const created = server([{ status: 403, code: "forbidden" }]);
    await expect(keepServerText(new QueryClient(), ID)).rejects.toMatchObject({ status: 403 });
    expect(created).toHaveLength(1);
  });
});

describe("waiting for pictures", () => {
  test("tells stored, failed and still waiting apart", async () => {
    expect(await settledWithin(Promise.resolve(true), 50)).toBe("stored");
    expect(await settledWithin(Promise.resolve(false), 50)).toBe("failed");
    expect(await settledWithin(new Promise(() => undefined), 5)).toBe("waiting");
  });
});

describe("locking the text while it loads", () => {
  function lock() {
    const events: string[] = [];
    const text = createTextLock(
      (held) => events.push(held ? "locked" : "open"),
      () => () => events.push("focus"),
    );
    return { events, text };
  }

  test("opens before the focus returns", async () => {
    const { events, text } = lock();
    const result = await text.whileHeld(async () => {
      expect(text.held()).toBe(true);
      return "loaded";
    });
    expect(result).toBe("loaded");
    expect(text.held()).toBe(false);
    expect(events).toEqual(["locked", "open", "focus"]);
  });

  test("opens after a failure", async () => {
    const { events, text } = lock();
    await expect(text.whileHeld(() => Promise.reject(new Error("offline")))).rejects.toThrow(
      "offline",
    );
    expect(text.held()).toBe(false);
    expect(events).toEqual(["locked", "open", "focus"]);
  });

  test("stays locked until the last load ends", async () => {
    const { events, text } = lock();
    await text.whileHeld(async () => {
      await text.whileHeld(async () => undefined);
      expect(text.held()).toBe(true);
    });
    expect(events.filter((event) => event !== "focus")).toEqual(["locked", "open"]);
  });
});
