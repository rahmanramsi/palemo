import { describe, expect, test } from "bun:test";

import {
  activeMentionQuery,
  bodyToDraft,
  draftToBody,
  insertMention,
  mentionMarkdown,
} from "../src/features/collaboration/mentions";

const ana = { id: "0193b5e2-7c1a-7d2e-9f00-00000000000a", name: "Ana" };
const anaRita = { id: "0193b5e2-7c1a-7d2e-9f00-00000000000b", name: "Ana Rita" };
const odd = { id: "0193b5e2-7c1a-7d2e-9f00-00000000000c", name: "*Bo* [x](javascript:1)" };

describe("mentions", () => {
  test("draft text becomes id tokens, longest name first", () => {
    const body = draftToBody("Hi @Ana Rita and @Ana, @Anabel", [ana, anaRita]);
    expect(body).toBe(`Hi @[user:${anaRita.id}] and @[user:${ana.id}], @Anabel`);
  });

  test("a stored body round-trips through the draft", () => {
    const body = `ping @[user:${ana.id}] and @[user:${anaRita.id}]`;
    const draft = bodyToDraft(body, [ana, anaRita], "Unknown");
    expect(draft.text).toBe("ping @Ana and @Ana Rita");
    expect(draftToBody(draft.text, draft.picked)).toBe(body);
  });

  test("names render escaped so they cannot inject markdown", () => {
    const md = mentionMarkdown(`@[user:${odd.id}] hi`, [odd], "Unknown");
    expect(md).toBe("**@\\*Bo\\* \\[x\\]\\(javascript:1\\)** hi");
    expect(mentionMarkdown("@[user:0193b5e2-7c1a-7d2e-9f00-ffffffffffff]", [], "Unknown")).toBe(
      "**@Unknown**",
    );
  });

  test("the query starts at an @ that begins a word", () => {
    expect(activeMentionQuery("hello @an", 9)).toEqual({ start: 6, query: "an" });
    expect(activeMentionQuery("mail a@b", 8)).toBeNull();
    expect(activeMentionQuery("@ana\nx", 6)).toBeNull();
    expect(activeMentionQuery("@", 1)).toEqual({ start: 0, query: "" });
  });

  test("picking a person replaces the query", () => {
    const q = activeMentionQuery("hey @an", 7);
    expect(q).not.toBeNull();
    expect(insertMention("hey @an", q!, 7, anaRita)).toEqual({ text: "hey @Ana Rita ", caret: 14 });
  });
});
