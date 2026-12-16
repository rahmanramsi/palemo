import { describe, expect, test } from "bun:test";

import { EditorTopBar, ViewerTopBar } from "../../src/features/knowledge/editor/editor-top-bar";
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

function viewer(props: { compact?: boolean; edit?: boolean; share?: boolean }) {
  return renderHtml(
    <ViewerTopBar
      title="Quarterly SOP"
      draft={false}
      compact={props.compact ?? false}
      actions={[{ id: "info", label: "Info", onSelect: noop }]}
      onBack={noop}
      onEdit={props.edit ? noop : undefined}
      onShare={props.share ? noop : undefined}
    />,
  );
}

describe("ViewerTopBar", () => {
  test("readers see back, the title, the Viewing mode and the more menu only", () => {
    const html = viewer({});
    expect(html).toContain('aria-label="Back"');
    expect(html).toMatch(/<h1[^>]*>Quarterly SOP<\/h1>/);
    expect(html).toContain('data-mode="viewing"');
    expect(html).toContain(">Viewing<");
    expect(html).toContain('aria-label="More actions"');
    expect(html).not.toContain('aria-label="Title"');
    expect(html).not.toContain("save-status");
    expect(html).not.toContain("Undo");
    expect(html).not.toContain("Redo");
    expect(html).not.toContain("Link to work");
    expect(html).not.toContain("Share");
    expect(html).not.toContain(">Edit<");
  });

  test("writers get Edit and Share", () => {
    const html = viewer({ edit: true, share: true });
    expect(html).toMatch(/<button[^>]*>.*Edit<\/button>/s);
    expect(html).toMatch(/<button[^>]*>.*Share<\/button>/s);
  });

  test("keeps Edit and Share as icon buttons on a phone", () => {
    const html = viewer({ compact: true, edit: true, share: true });
    expect(html).toMatch(/<button[^>]*aria-label="Edit"/);
    expect(html).toMatch(/<button[^>]*aria-label="Share"/);
    expect(html).toContain('class="sr-only">Viewing<');
  });
});
