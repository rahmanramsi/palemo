import { describe, expect, test } from "bun:test";

import {
  createAutosave,
  type Autosave,
  type SaveOutcome,
} from "../src/features/tasks/description/autosave";
import {
  noteOwnTextSave,
  registerPendingText,
  settlePendingText,
  versionAfterOwnTextSaves,
} from "../src/features/tasks/description/pending-text";
import type { TextBase } from "../src/features/tasks/edit-model";

const settle = (ms = 25) => new Promise((resolve) => setTimeout(resolve, ms));

function setup(save?: (base: TextBase, text: string) => Promise<SaveOutcome>) {
  const sent: { version: number; text: string }[] = [];
  const autosave: Autosave = createAutosave({
    base: { version: 1, text: "a" },
    delayMs: 5,
    maxLength: 10,
    save: async (base, text) => {
      sent.push({ version: base.version, text });
      return save ? save(base, text) : { kind: "saved", version: base.version + 1 };
    },
  });
  return { autosave, sent };
}

describe("autosave", () => {
  test("saves once after a pause with the newest text", async () => {
    const { autosave, sent } = setup();
    autosave.change(() => "ab");
    autosave.change(() => "abc");
    expect(autosave.get().status).toBe("pending");
    await settle();
    expect(sent).toEqual([{ version: 1, text: "abc" }]);
    expect(autosave.get().status).toBe("saved");
    expect(autosave.isUnsaved()).toBe(false);
  });

  test("sends nothing when the text is back to what is saved", async () => {
    const { autosave, sent } = setup();
    autosave.change(() => "a");
    await settle();
    expect(sent).toEqual([]);
    expect(autosave.get().status).toBe("idle");
  });

  test("keeps one request in flight and saves later typing after it", async () => {
    const waiting: (() => void)[] = [];
    const { autosave, sent } = setup(
      (base) =>
        new Promise((resolve) => {
          waiting.push(() => resolve({ kind: "saved", version: base.version + 1 }));
        }),
    );
    autosave.change(() => "ab");
    const first = autosave.flush();
    await settle(1);
    autosave.change(() => "abc");
    await settle();
    expect(sent.length).toBe(1);
    waiting.shift()?.();
    await settle();
    expect(sent[1]).toEqual({ version: 2, text: "abc" });
    waiting.shift()?.();
    expect(await first).toBe(true);
  });

  test("keeps the text after an error and saves it on retry", async () => {
    let fails = true;
    const { autosave } = setup((base) =>
      fails
        ? Promise.reject(new Error("offline"))
        : Promise.resolve({ kind: "saved", version: base.version + 1 }),
    );
    autosave.change(() => "ab");
    expect(await autosave.flush()).toBe(false);
    expect(autosave.get().status).toBe("error");
    expect(autosave.isUnsaved()).toBe(true);
    fails = false;
    expect(await autosave.flush()).toBe(true);
    expect(autosave.base()).toEqual({ version: 2, text: "ab" });
  });

  test("never sends text over the limit and counts characters, not code units", async () => {
    const { autosave, sent } = setup();
    autosave.change(() => "😀".repeat(11));
    expect(await autosave.flush()).toBe(false);
    expect(autosave.get()).toMatchObject({ status: "too_long", length: 11 });
    expect(sent).toEqual([]);
    autosave.change(() => "😀".repeat(10));
    expect(await autosave.flush()).toBe(true);
  });

  test("stops on a conflict until the user chooses", async () => {
    let asked = false;
    const { autosave, sent } = setup((base) => {
      if (asked) return Promise.resolve({ kind: "saved", version: base.version + 1 });
      asked = true;
      return Promise.resolve({ kind: "ask", base: { version: 7, text: "theirs" } });
    });
    autosave.change(() => "mine");
    expect(await autosave.flush()).toBe(false);
    autosave.change(() => "mine 2");
    await settle();
    expect(sent.length).toBe(1);
    expect(autosave.get().theirs?.text).toBe("theirs");
    expect(await autosave.keepMine()).toBe(true);
    expect(sent[1]).toEqual({ version: 7, text: "mine 2" });
  });

  test("takes the other text without saving", async () => {
    const { autosave, sent } = setup(() =>
      Promise.resolve({ kind: "ask", base: { version: 7, text: "theirs" } }),
    );
    autosave.change(() => "mine");
    await autosave.flush();
    expect(autosave.takeTheirs()).toBe("theirs");
    await settle();
    expect(sent.length).toBe(1);
    expect(autosave.isUnsaved()).toBe(false);
  });

  test("a newer version replaces untouched text and never typed text", () => {
    const { autosave } = setup();
    expect(autosave.rebase({ version: 2, text: "a" })).toBe("adopted");
    expect(autosave.rebase({ version: 3, text: "new" })).toBe("replaced");
    autosave.change(() => "mine");
    expect(autosave.rebase({ version: 4, text: "newer" })).toBe("ignored");
    expect(autosave.get().status).toBe("conflict");
    autosave.dispose();
  });
});

describe("pending text", () => {
  test("another change waits for the text and uses the version it produced", async () => {
    const stop = registerPendingText("t1", () => {
      noteOwnTextSave("t1", 3, 4);
      noteOwnTextSave("t1", 4, 5);
      return Promise.resolve(true);
    });
    expect(await settlePendingText("t1", 3)).toBe(5);
    stop();
  });

  test("a version changed by someone else is left alone", () => {
    noteOwnTextSave("t2", 3, 4);
    expect(versionAfterOwnTextSaves("t2", 2)).toBe(2);
    expect(versionAfterOwnTextSaves("t3", 3)).toBe(3);
  });
});
