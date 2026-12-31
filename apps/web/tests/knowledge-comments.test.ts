import { describe, expect, test } from "bun:test";

import {
  anchorText,
  commentMadeAt,
  marksToRemove,
  newCommentId,
} from "../src/features/knowledge/document/comments/comment-ids";
import {
  marginWidth,
  MARGIN_ROOM_PX,
  placeCards,
} from "../src/features/knowledge/document/comments/margin-layout";

const overlaps = (cards: { id: string; height: number }[], tops: Map<string, number>) => {
  const placed = cards
    .map(({ id, height }) => ({ top: tops.get(id) ?? 0, height }))
    .sort((a, b) => a.top - b.top);
  return placed.some((card, i) => {
    const before = placed[i - 1];
    return before !== undefined && before.top + before.height > card.top;
  });
};

describe("margin cards", () => {
  test("stand beside their text when there is room", () => {
    const tops = placeCards(
      [
        { id: "a", want: 0, height: 100 },
        { id: "b", want: 300, height: 100 },
      ],
      null,
    );
    expect([...tops]).toEqual([
      ["a", 0],
      ["b", 300],
    ]);
  });

  test("never overlap, also with many comments on one line and one tall card", () => {
    const cards = Array.from({ length: 12 }, (_, i) => ({
      id: `c${i}`,
      want: i < 8 ? 200 : 210 + i,
      height: i === 3 ? 900 : 90,
    }));
    for (const pinned of [null, "c0", "c5", "c11"])
      expect(overlaps(cards, placeCards(cards, pinned))).toBe(false);
  });

  test("the shown comment stays beside its text and pushes the others away", () => {
    const cards = [
      { id: "a", want: 300, height: 120 },
      { id: "b", want: 310, height: 120 },
      { id: "c", want: 320, height: 120 },
    ];
    const tops = placeCards(cards, "b");
    expect(tops.get("b")).toBe(310);
    expect(tops.get("a")).toBe(182);
    expect(tops.get("c")).toBe(438);
  });

  test("no card is pushed above the start of the text", () => {
    const cards = ["a", "b", "c"].map((id, i) => ({ id, want: 10 * i, height: 120 }));
    expect([...placeCards(cards, "c").values()].toSorted((x, y) => x - y)).toEqual([0, 128, 256]);
  });

  test("fit the free space beside the text", () => {
    expect(marginWidth(MARGIN_ROOM_PX)).toBe(188);
    expect(marginWidth(2000)).toBe(320);
  });
});

describe("comment marks", () => {
  const now = 1_800_000_000_000;

  test("an id carries the time it was made", () => {
    expect(commentMadeAt(newCommentId(now))).toBe(now);
    expect(commentMadeAt("imported-1")).toBeNull();
  });

  test("marks without a comment go away only when that is certain", () => {
    const old = newCommentId(now - 3_600_000);
    const fresh = newCommentId(now - 1000);
    const marks = ["known", "imported", old, fresh, "draft-kept"];
    const known = { askedAt: now, ids: new Set(["known"]) };
    expect(marksToRemove(marks, known, new Set(), now - 10, "draft-kept")).toEqual([
      "imported",
      old,
    ]);
    expect(marksToRemove(marks, null, new Set(), now - 10, null)).toEqual([]);
    expect(marksToRemove(marks, known, new Set(), now + 10, null)).toEqual([]);
    expect(marksToRemove(marks, null, new Set(["known"]), now, null)).toEqual(["known"]);
  });

  test("a quoted passage is one short line", () => {
    expect(anchorText("  satu\n\tdua  ")).toBe("satu dua");
    expect([...anchorText("😀".repeat(200))]).toHaveLength(160);
  });
});
