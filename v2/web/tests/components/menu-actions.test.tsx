import { describe, expect, test } from "bun:test";

import {
  useEditorMenuActions,
  useReadMenuActions,
  type EditorMenuHandlers,
  type ReadMenuHandlers,
} from "../../src/features/knowledge/editor/menu-actions";
import type { DetailAction } from "../../src/shared/detail/detail-actions";
import { renderHtml } from "./render";

const noop = () => undefined;

function collect(use: () => DetailAction[]): DetailAction[] {
  let out: DetailAction[] = [];
  function Probe() {
    out = use();
    return null;
  }
  renderHtml(<Probe />);
  return out;
}

const editorHandlers: EditorMenuHandlers = {
  details: noop,
  link: noop,
  comments: noop,
  history: noop,
  name: noop,
  docx: noop,
  pdf: noop,
  remove: noop,
};

const readHandlers: ReadMenuHandlers = {
  docx: noop,
  pdf: noop,
  history: noop,
  link: noop,
  comments: noop,
  activity: noop,
  remove: noop,
};

describe("editor ⋯ menu", () => {
  test("holds every secondary action, delete last and destructive", () => {
    const actions = collect(() => useEditorMenuActions({ canDownload: true, on: editorHandlers }));
    expect(actions.map((a) => a.label)).toEqual([
      "Details",
      "Link to work",
      "Comments",
      "Version history",
      "Name version",
      "Download DOCX",
      "Export PDF",
      "Delete document",
    ]);
    expect(actions.at(-1)?.destructive).toBe(true);
    expect(actions.filter((a) => a.destructive)).toHaveLength(1);
    expect(actions.some((a) => a.disabledReason)).toBe(false);
  });

  test("download is disabled until something is saved", () => {
    const actions = collect(() => useEditorMenuActions({ canDownload: false, on: editorHandlers }));
    expect(actions.find((a) => a.id === "docx")?.disabledReason).toBe("Nothing saved yet");
  });

  test("calls the matching handler", () => {
    const calls: string[] = [];
    const on = Object.fromEntries(
      Object.keys(editorHandlers).map((key) => [key, () => calls.push(key)]),
    ) as EditorMenuHandlers;
    const actions = collect(() => useEditorMenuActions({ canDownload: true, on }));
    for (const action of actions) action.onSelect();
    expect(calls).toEqual([
      "details",
      "link",
      "comments",
      "history",
      "name",
      "docx",
      "pdf",
      "remove",
    ]);
  });
});

describe("read view ⋯ menu", () => {
  test("writers get link and delete", () => {
    const actions = collect(() => useReadMenuActions({ editable: true, on: readHandlers }));
    expect(actions.map((a) => a.id)).toEqual([
      "docx",
      "pdf",
      "history",
      "link",
      "comments",
      "activity",
      "delete",
    ]);
  });

  test("readers can still download, export and see history", () => {
    const actions = collect(() => useReadMenuActions({ editable: false, on: readHandlers }));
    expect(actions.map((a) => a.id)).toEqual(["docx", "pdf", "history", "comments", "activity"]);
    expect(actions.some((a) => a.destructive)).toBe(false);
  });

  test("no download without a document", () => {
    const actions = collect(() =>
      useReadMenuActions({ editable: false, on: { ...readHandlers, docx: null } }),
    );
    expect(actions.map((a) => a.id)).not.toContain("docx");
  });
});
