import { afterAll, beforeEach, describe, expect, jest, test } from "bun:test";
import { createElement, Suspense } from "react";
import { renderToReadableStream } from "react-dom/server";

const ROUTER_MARK = "tanstack_router_reload:Importing a module script failed.";
const missing = () => new TypeError("Importing a module script failed.");

const names = ["window", "sessionStorage", "location", "navigator"] as const;
const original = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
const define = (name: string, value: unknown) =>
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

let page: EventTarget;
let reload: ReturnType<typeof jest.fn>;
let store: Record<string, string>;
let documentNo = 0;

type Lazy = typeof import("../src/shared/lib/lazy");
const openDocument = async (): Promise<Lazy> => {
  page = new EventTarget();
  define("window", page);
  return (await import(`../src/shared/lib/lazy.ts?document=${++documentNo}`)) as Lazy;
};

const storageMethods = {
  getItem(this: Record<string, string>, key: string) {
    return this[key] ?? null;
  },
  setItem(this: Record<string, string>, key: string, value: string) {
    this[key] = value;
  },
  removeItem(this: Record<string, string>, key: string) {
    delete this[key];
  },
};

const setStore = (items: Record<string, string>) => {
  store = Object.assign(Object.create(storageMethods), items) as Record<string, string>;
  define("sessionStorage", store);
};
const stored = () => ({ ...store });

beforeEach(() => {
  setStore({});
  reload = jest.fn();
  define("location", { reload });
  define("navigator", { onLine: true });
});

afterAll(() => {
  names.forEach((name, i) => {
    const descriptor = original[i];
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  });
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

async function show(lazy: Lazy, factory: () => Promise<{ default: () => string }>, key: string) {
  const Part = lazy.lazyWithRetry(factory, key);
  const errors: unknown[] = [];
  const stream = await renderToReadableStream(
    createElement(Suspense, { fallback: "waiting" }, createElement(Part)),
    { onError: (error) => void errors.push(error) },
  );
  const html = new Response(stream).text();
  html.catch(() => undefined);
  await settle();
  return { errors, html };
}

describe("router reload marks", () => {
  test("a page that loads clears the mark, so the next deploy reloads again", async () => {
    setStore({ [ROUTER_MARK]: "1", other: "kept" });
    (await openDocument()).clearRouterReloadMarksUnlessChunkFailed();
    expect(stored()).toEqual({ other: "kept" });
  });

  test("a chunk that keeps failing keeps the mark, so the page does not reload forever", async () => {
    setStore({ [ROUTER_MARK]: "1" });
    const lazy = await openDocument();
    lazy.notePageChunkFailure(missing().message);
    lazy.clearRouterReloadMarksUnlessChunkFailed();
    expect(store[ROUTER_MARK]).toBe("1");
  });

  test("a failure on a page that stays leaves the reload to the router", async () => {
    (await openDocument()).notePageChunkFailure(missing().message);
    expect(stored()).toEqual({});
  });

  test("a failure while leaving or offline stops the router reload", async () => {
    const leaving = await openDocument();
    page.dispatchEvent(new Event("beforeunload"));
    leaving.notePageChunkFailure(missing().message);
    expect(store[ROUTER_MARK]).toBe("1");

    setStore({});
    define("navigator", { onLine: false });
    (await openDocument()).notePageChunkFailure(missing().message);
    expect(store[ROUTER_MARK]).toBe("1");
  });

  test("a page shown again is no longer leaving", async () => {
    const lazy = await openDocument();
    page.dispatchEvent(new Event("beforeunload"));
    page.dispatchEvent(new Event("pageshow"));
    lazy.notePageChunkFailure(missing().message);
    expect(stored()).toEqual({});
  });
});

describe("lazyWithRetry", () => {
  test("reloads once, then shows the error", async () => {
    const fail = () => Promise.reject(missing());
    const lazy = await openDocument();
    await show(lazy, fail, "part");
    expect(reload).toHaveBeenCalledTimes(1);

    const { errors } = await show(lazy, fail, "part");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(errors).toHaveLength(1);
  });

  test("does not reload while leaving, and loads again when the page stays", async () => {
    const lazy = await openDocument();
    let calls = 0;
    page.dispatchEvent(new Event("beforeunload"));
    const { errors, html } = await show(
      lazy,
      () =>
        ++calls === 1 ? Promise.reject(missing()) : Promise.resolve({ default: () => "part" }),
      "part",
    );
    expect({ calls, errors, store: stored() }).toEqual({ calls: 1, errors: [], store: {} });
    expect(reload).not.toHaveBeenCalled();

    page.dispatchEvent(new Event("pageshow"));
    expect(await html).toContain("part");
    expect(calls).toBe(2);
    expect(reload).not.toHaveBeenCalled();
  });
});
