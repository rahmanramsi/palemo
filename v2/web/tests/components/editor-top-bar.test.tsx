import { describe, expect, test } from "bun:test";

import { EditorTopBar } from "../../src/features/knowledge/editor/editor-top-bar";
import type { SaveState } from "../../src/features/knowledge/editor/use-document-session";
import { renderHtml } from "./render";

const noop = () => undefined;

function bar(props: { compact?: boolean; state?: SaveState; share?: boolean; draft?: boolean }) {
  return renderHtml(
    <EditorTopBar
      title="Quarterly SOP"
      draft={props.draft ?? false}
      state={props.state ?? { kind: "idle" }}
      compact={props.compact ?? false}
      actions={[{ id: "details", label: "Details", onSelect: noop }]}
      onBack={noop}
      onRename={() => Promise.resolve(true)}
      onRetry={noop}
      onShare={props.share === false ? undefined : noop}
    />,
  );
}

describe("EditorTopBar", () => {
  test("shows back, title, share and the more menu", () => {
    const html = bar({});
    expect(html).toContain('aria-label="Back"');
    expect(html).toContain('aria-keyshortcuts="Escape"');
    expect(html).toContain('aria-label="Title"');
    expect(html).toContain('value="Quarterly SOP"');
    expect(html).toMatch(/<button[^>]*>.*Share<\/button>/s);
    expect(html).toContain('aria-label="More actions"');
  });

  test("keeps share visible as an icon button on a phone", () => {
    const html = bar({ compact: true });
    expect(html).toMatch(/<button[^>]*aria-label="Share"/);
    expect(html).toContain('aria-label="More actions"');
  });

  test("hides share when the caller can't share", () => {
    const html = bar({ share: false });
    expect(html).not.toContain("Share");
  });

  test("marks drafts on wide screens only", () => {
    expect(bar({ draft: true })).toContain(">Draft<");
    expect(bar({ draft: true, compact: true })).not.toContain(">Draft<");
  });

  test.each([
    [{ kind: "idle" } as SaveState, null],
    [{ kind: "pending" } as SaveState, "Saving…"],
    [{ kind: "saving" } as SaveState, "Saving…"],
    [{ kind: "saved", at: 1 } as SaveState, "Saved"],
  ])("save status %o", (state, text) => {
    const html = bar({ state });
    expect(html).toContain(`data-state="${state.kind}"`);
    if (text) expect(html).toContain(text);
    expect(html).not.toContain("Retry");
  });

  test("failed save offers retry", () => {
    const html = bar({ state: { kind: "failed", error: new Error("x") } });
    expect(html).toContain("Not saved");
    expect(html).toMatch(/<button[^>]*>Retry<\/button>/);
    expect(html).toContain('role="status"');
  });
});
