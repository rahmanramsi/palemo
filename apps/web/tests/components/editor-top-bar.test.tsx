import { describe, expect, test } from "bun:test";

import {
  BackButton,
  EditButton,
  SaveStatus,
  ShareButton,
  TitleInput,
  ViewingBadge,
} from "../../src/features/knowledge/editor/editor-top-bar";
import type { SaveState } from "../../src/features/knowledge/editor/use-document-session";
import { renderHtml } from "./render";

const noop = () => undefined;

describe("document top bar", () => {
  test("back names its shortcut", () => {
    const html = renderHtml(<BackButton onBack={noop} />);
    expect(html).toContain('aria-label="Back"');
    expect(html).toContain('aria-keyshortcuts="Escape"');
  });

  test("the title can be changed in place", () => {
    const html = renderHtml(
      <TitleInput title="Quarterly SOP" onRename={() => Promise.resolve(true)} />,
    );
    expect(html).toContain('aria-label="Title"');
    expect(html).toContain('value="Quarterly SOP"');
  });

  test("edit, share and the viewing mode show their label", () => {
    expect(renderHtml(<EditButton onEdit={noop} />)).toMatch(/<button[^>]*>.*Edit<\/button>/s);
    expect(renderHtml(<ShareButton onShare={noop} />)).toMatch(/<button[^>]*>.*Share<\/button>/s);
    expect(renderHtml(<ViewingBadge />)).toContain("Viewing");
  });

  test.each([
    [{ kind: "idle" } as SaveState, null],
    [{ kind: "pending" } as SaveState, "Saving…"],
    [{ kind: "saving" } as SaveState, "Saving…"],
    [{ kind: "saved", at: 1 } as SaveState, "Saved"],
  ])("save status %o", (state, text) => {
    const html = renderHtml(<SaveStatus state={state} onRetry={noop} />);
    expect(html).toContain(`data-state="${state.kind}"`);
    if (text) expect(html).toContain(text);
    expect(html).not.toContain("Retry");
  });

  test("failed save offers retry", () => {
    const html = renderHtml(
      <SaveStatus state={{ kind: "failed", error: new Error("x") }} onRetry={noop} />,
    );
    expect(html).toContain("Not saved");
    expect(html).toMatch(/<button[^>]*>Retry<\/button>/);
    expect(html).toContain('role="status"');
  });
});
