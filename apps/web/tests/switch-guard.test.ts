import { afterAll, beforeAll, expect, test } from "bun:test";

import { guardSwitch, whenSwitchAllowed } from "../src/app/shell/switch-guard";

const scope = globalThis as { document?: unknown };
const realDocument = scope.document;
beforeAll(() => {
  scope.document = { querySelector: () => null };
});
afterAll(() => {
  scope.document = realDocument;
});

test("a switch waits for the page that holds unsaved input", () => {
  let switched = 0;
  const waiting: (() => void)[] = [];
  const release = guardSwitch((proceed) => waiting.push(proceed));
  whenSwitchAllowed(() => (switched += 1));
  expect(switched).toBe(0);
  waiting[0]?.();
  expect(switched).toBe(1);
  release();
  whenSwitchAllowed(() => (switched += 1));
  expect(switched).toBe(2);
  expect(waiting).toHaveLength(1);
});

test("releasing an older guard keeps the newer one", () => {
  const asked: string[] = [];
  const older = guardSwitch(() => asked.push("older"));
  const newer = guardSwitch(() => asked.push("newer"));
  older();
  whenSwitchAllowed(() => asked.push("switched"));
  newer();
  expect(asked).toEqual(["newer"]);
});
