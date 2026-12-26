import { describe, expect, test } from "bun:test";

import { MISSION_TEXT_MAX, MISSIONS_MAX } from "../src/features/objectives/missions";
import {
  addMission,
  changesOf,
  discardMission,
  draftOf,
  missionIssues,
  missionLines,
  missionNumbers,
  moveMissionBy,
  moveMissionToGap,
  pasteMissions,
  rebaseOnLatest,
  restoreMission,
  savedMissionKey,
  setMissionText,
  type StatementDraft,
  type StatementSnapshot,
} from "../src/features/objectives/statement-draft";

const mission = (id: string, text = `Text ${id}`) => ({ id, text });
const snapshot = (over: Partial<StatementSnapshot> = {}): StatementSnapshot => ({
  id: "d1",
  version: 3,
  vision: "Old vision",
  missions: [mission("a"), mission("b"), mission("c")],
  ...over,
});
const texts = (draft: StatementDraft) => draft.missions.map((m) => m.text);

describe("opening and saving", () => {
  test("nothing changed sends nothing", () => {
    expect(changesOf(draftOf(snapshot()))).toBeNull();
    expect(changesOf(setMissionText(draftOf(snapshot()), "a", " Text a "))).toBeNull();
  });

  test("only the changed part is sent, saved missions keep their ids", () => {
    const draft = draftOf(snapshot());
    expect(changesOf({ ...draft, vision: "  " })).toEqual({ vision: null });
    expect(changesOf(setMissionText(draft, "b", "New b"))).toEqual({
      missions: [mission("a"), mission("b", "New b"), mission("c")],
    });
  });

  test("blank new rows are dropped", () => {
    const { draft, focusKey } = addMission(draftOf(snapshot()), "a");
    expect(draft.missions[1]?.key).toBe(focusKey as string);
    expect(changesOf(draft)).toBeNull();
    expect(missionIssues(draft).size).toBe(0);
  });

  test("a new row is saved at its place without an id", () => {
    const { draft, focusKey } = addMission(draftOf(snapshot()), "a");
    expect(changesOf(setMissionText(draft, focusKey as string, " New ")).missions).toEqual([
      mission("a"),
      { text: "New" },
      mission("b"),
      mission("c"),
    ]);
  });
});

describe("paste", () => {
  test("lines lose list markers and blanks", () => {
    expect(missionLines("1. One\r\n2) Two\n\n- Three\n• Four\n  Five ")).toEqual([
      "One",
      "Two",
      "Three",
      "Four",
      "Five",
    ]);
  });

  test("one line is a normal paste", () => {
    expect(pasteMissions(draftOf(snapshot()), "a", "One\n", false)).toBeNull();
  });

  test("into an empty row the first line fills it", () => {
    const opened = addMission(draftOf(snapshot()));
    const pasted = pasteMissions(opened.draft, opened.focusKey as string, "One\nTwo\nThree", false);
    expect(texts(pasted!.draft)).toEqual(["Text a", "Text b", "Text c", "One", "Two", "Three"]);
    expect(pasted!.focusKey).toBe(pasted!.draft.missions.at(-1)!.key);
  });

  test("into a filled row the typed text stays and the lines go below", () => {
    const pasted = pasteMissions(draftOf(snapshot()), "a", "One\nTwo", false);
    expect(texts(pasted!.draft)).toEqual(["Text a", "One", "Two", "Text b", "Text c"]);
  });

  test("over the whole text the row keeps its id", () => {
    const pasted = pasteMissions(draftOf(snapshot()), "a", "One\nTwo", true);
    expect(pasted!.draft.missions[0]).toMatchObject({ id: "a", text: "One" });
    expect(texts(pasted!.draft)).toEqual(["One", "Two", "Text b", "Text c"]);
  });

  test("lines past the limit stay and are marked", () => {
    const many = Array.from({ length: MISSIONS_MAX }, (_, i) => `Line ${i}`).join("\n");
    const { draft } = pasteMissions(draftOf(snapshot()), "c", many, false)!;
    expect(draft.missions).toHaveLength(MISSIONS_MAX + 3);
    const marked = [...missionIssues(draft)];
    expect(marked.map(([, issue]) => issue)).toEqual(["too_many", "too_many", "too_many"]);
    expect(marked.map(([key]) => key)).toEqual(draft.missions.slice(-3).map((m) => m.key));
  });
});

describe("order", () => {
  const order = (draft: StatementDraft) => draft.missions.map((m) => m.key).join("");

  test("dropping next to itself changes nothing", () => {
    const draft = draftOf(snapshot());
    expect(moveMissionToGap(draft, "b", 1)).toBe(draft);
    expect(moveMissionToGap(draft, "b", 2)).toBe(draft);
  });

  test("a gap is between rows", () => {
    const draft = draftOf(snapshot());
    expect(order(moveMissionToGap(draft, "a", 3))).toBe("bca");
    expect(order(moveMissionToGap(draft, "c", 0))).toBe("cab");
  });

  test("steps stop at the ends and pass archived rows", () => {
    const draft = draftOf(snapshot());
    expect(moveMissionBy(draft, "a", -1)).toBe(draft);
    expect(moveMissionBy(draft, "c", 1)).toBe(draft);
    const archived = discardMission(draft, "b").draft;
    expect(order(moveMissionBy(archived, "a", 1))).toBe("bca");
    expect(order(moveMissionBy(archived, "c", -1))).toBe("cab");
  });

  test("the saved order is the list order", () => {
    const moved = moveMissionToGap(draftOf(snapshot()), "c", 0);
    expect(changesOf(moved)?.missions?.map((m) => m.id)).toEqual(["c", "a", "b"]);
  });
});

describe("archive", () => {
  test("a saved mission stays visible, loses its number and is left out", () => {
    const { draft } = discardMission(draftOf(snapshot()), "a");
    expect(draft.missions).toHaveLength(3);
    expect(missionNumbers(draft).get("a")).toBeUndefined();
    expect(missionNumbers(draft).get("b")).toBe(1);
    expect(changesOf(draft)?.missions?.map((m) => m.id)).toEqual(["b", "c"]);
    expect(changesOf(restoreMission(draft, "a"))).toBeNull();
  });

  test("a new row is removed and focus goes to its neighbour", () => {
    const added = addMission(draftOf(snapshot()), "a");
    const removed = discardMission(added.draft, added.focusKey as string);
    expect(removed.draft.missions).toHaveLength(3);
    expect(removed.focusKey).toBe("a");
  });

  test("an emptied saved mission is an error, not an archive", () => {
    const draft = setMissionText(draftOf(snapshot()), "b", "  ");
    expect([...missionIssues(draft)]).toEqual([["b", "empty"]]);
  });
});

describe("limits", () => {
  test("length counts characters like the server", () => {
    const fits = setMissionText(draftOf(snapshot()), "b", "😀".repeat(MISSION_TEXT_MAX));
    expect(missionIssues(fits).size).toBe(0);
    const long = setMissionText(fits, "c", "a".repeat(MISSION_TEXT_MAX + 1));
    expect([...missionIssues(long)]).toEqual([["c", "too_long"]]);
  });

  test("a server row number points at the row that was sent", () => {
    const archived = discardMission(draftOf(snapshot()), "a").draft;
    const { draft } = addMission(archived, "b");
    expect(savedMissionKey(draft, 0)).toBe("b");
    expect(savedMissionKey(draft, 1)).toBe("c");
  });
});

describe("conflict", () => {
  test("typed text stays and shows the newer text", () => {
    const typed = {
      ...setMissionText(draftOf(snapshot()), "a", "My a"),
      vision: "My vision",
    };
    const latest = snapshot({
      version: 4,
      vision: "Their vision",
      missions: [mission("a", "Their a"), mission("b", "Their b"), mission("c")],
    });
    const next = rebaseOnLatest(typed, latest);
    expect(next.base.version).toBe(4);
    expect(next.vision).toBe("My vision");
    expect(next.newerVision).toBe("Their vision");
    expect(next.missions[0]).toMatchObject({
      text: "My a",
      notice: { kind: "newer", text: "Their a" },
    });
    expect(next.missions[1]).toMatchObject({ text: "Their b", notice: null });
  });

  test("added, archived and new rows", () => {
    const { draft, focusKey } = addMission(setMissionText(draftOf(snapshot()), "b", "My b"));
    const typed = setMissionText(draft, focusKey as string, "Mine");
    const latest = snapshot({ version: 4, missions: [mission("a"), mission("x")] });
    const next = rebaseOnLatest(typed, latest);
    expect(texts(next)).toEqual(["Text a", "Text x", "My b", "Mine"]);
    expect(next.missions[1]?.notice).toEqual({ kind: "added" });
    expect(next.missions[2]).toMatchObject({ id: null, notice: { kind: "archived-elsewhere" } });
    expect(changesOf(next)?.missions).toEqual([
      mission("a"),
      mission("x"),
      { text: "My b" },
      { text: "Mine" },
    ]);
  });

  test("my order wins only when I moved something", () => {
    const latest = snapshot({ missions: [mission("c"), mission("a"), mission("b")] });
    expect(changesOf(rebaseOnLatest(draftOf(snapshot()), latest))).toBeNull();
    const moved = moveMissionToGap(draftOf(snapshot()), "b", 0);
    expect(rebaseOnLatest(moved, latest).missions.map((m) => m.key)).toEqual(["b", "a", "c"]);
  });
});
