import { describe, expect, test } from "bun:test";

import {
  useDocumentMenuActions,
  type DocumentMenuHandlers,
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

const handlers: DocumentMenuHandlers = {
  info: noop,
  comments: noop,
  history: noop,
  name: noop,
  activity: noop,
  docx: noop,
  remove: noop,
};

function menu(opts: { editable: boolean; editing: boolean; canDownload?: boolean }) {
  return collect(() =>
    useDocumentMenuActions({
      editable: opts.editable,
      editing: opts.editing,
      canDownload: opts.canDownload ?? true,
      pin: null,
      on: handlers,
    }),
  );
}

describe("document ⋯ menu", () => {
  test("editing holds every secondary action, delete last and destructive", () => {
    const actions = menu({ editable: true, editing: true });
    expect(actions.map((a) => a.label)).toEqual([
      "Open info",
      "Open comments",
      "Open version history",
      "Name version",
      "Open activity",
      "Download DOCX",
      "Delete document",
    ]);
    expect(actions.at(-1)?.destructive).toBe(true);
    expect(actions.filter((a) => a.destructive)).toHaveLength(1);
    expect(actions.some((a) => a.disabledReason)).toBe(false);
  });

  test("writers viewing a published document keep delete but not name version", () => {
    const actions = menu({ editable: true, editing: false });
    expect(actions.map((a) => a.id)).toEqual([
      "info",
      "comments",
      "history",
      "activity",
      "docx",
      "delete",
    ]);
  });

  test("readers can see info, comments, history and activity, and download", () => {
    const actions = menu({ editable: false, editing: false });
    expect(actions.map((a) => a.id)).toEqual(["info", "comments", "history", "activity", "docx"]);
    expect(actions.some((a) => a.destructive)).toBe(false);
  });

  test("download is disabled until something is saved", () => {
    const actions = menu({ editable: true, editing: true, canDownload: false });
    expect(actions.find((a) => a.id === "docx")?.disabledReason).toBe("Nothing saved yet");
  });

  test("calls the matching handler", () => {
    const calls: string[] = [];
    const on = Object.fromEntries(
      Object.keys(handlers).map((key) => [key, () => calls.push(key)]),
    ) as DocumentMenuHandlers;
    const actions = collect(() =>
      useDocumentMenuActions({ editable: true, editing: true, canDownload: true, pin: null, on }),
    );
    for (const action of actions) action.onSelect();
    expect(calls).toEqual(["info", "comments", "history", "name", "activity", "docx", "remove"]);
  });
});
