import { expect, test } from "bun:test";

import {
  draftAfterFailedSend,
  forgetOtherDrafts,
} from "../src/features/collaboration/comment-draft";

const ana = { id: "a", name: "Ana" };
const budi = { id: "b", name: "Budi" };

test("a failed send puts the comment back before what was typed since", () => {
  const sent = { text: "satu", picked: [ana] };
  expect(draftAfterFailedSend(sent, { text: "", picked: [] })).toEqual(sent);
  expect(draftAfterFailedSend(sent, { text: "dua", picked: [ana, budi] })).toEqual({
    text: "satu\n\ndua",
    picked: [ana, budi],
  });
});

test("drafts of other people are removed", () => {
  const entries: Record<string, string> = {
    "palemo-comment-draft:me:task": "mine",
    "palemo-comment-draft:other:task": "theirs",
    "palemo-comment-draft:task": "unknown",
    unrelated: "kept",
  };
  const storage = Object.assign(
    Object.create({ removeItem: (key: string) => delete entries[key] }),
    entries,
  );
  forgetOtherDrafts(storage as Storage, "me");
  expect(Object.keys(entries)).toEqual(["palemo-comment-draft:me:task", "unrelated"]);
});
