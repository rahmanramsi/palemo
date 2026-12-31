import { describe, expect, test } from "bun:test";

import { ApiError } from "../src/api/client";
import {
  createUnansweredSaves,
  isWorthRetrying,
  mayHaveArrived,
} from "../src/features/knowledge/document/save-failure";

const answered = (status: number) => new ApiError({ status, code: "x", title: "x" });

describe("a save that failed", () => {
  test("may have arrived when no clear answer came back", () => {
    expect([0, 500, 502, 503].map((status) => mayHaveArrived(answered(status)))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(mayHaveArrived(new TypeError("body cut off"))).toBe(true);
    expect([401, 403, 412, 413, 422].some((status) => mayHaveArrived(answered(status)))).toBe(
      false,
    );
  });

  test("is tried again only when waiting can help", () => {
    expect([0, 401, 408, 429, 503].every((status) => isWorthRetrying(answered(status)))).toBe(true);
    expect([403, 404, 412, 413, 422].some((status) => isWorthRetrying(answered(status)))).toBe(
      false,
    );
  });
});

describe("saves without an answer", () => {
  const content = { schema: 1, doc: { type: "doc", content: [{ type: "paragraph" }] } };
  const sum = new Bun.CryptoHasher("sha256").update(JSON.stringify(content)).digest("hex");

  test("are recognised by the sum the server reports", async () => {
    const unanswered = createUnansweredSaves();
    expect(await unanswered.includes(sum)).toBe(false);
    unanswered.add(content);
    unanswered.add({ ...content, schema: 2 });
    expect(await unanswered.includes(sum)).toBe(true);
    expect(await unanswered.includes("someone else")).toBe(false);
    expect(await unanswered.includes("")).toBe(false);
  });

  test("are forgotten after a save with an answer", async () => {
    const unanswered = createUnansweredSaves();
    unanswered.add(content);
    unanswered.clear();
    expect(await unanswered.includes(sum)).toBe(false);
  });
});
