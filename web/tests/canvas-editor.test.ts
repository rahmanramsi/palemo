import { expect, test } from "bun:test";

import {
  fittedScale,
  linkAddress,
  pointsOf,
  toStored,
  withPictureUrls,
} from "@/features/knowledge/canvas/document-model";
import {
  EditorNotInstalledError,
  readManifest,
  type CanvasData,
} from "@/features/knowledge/canvas/editor-library";
import { pastedElements } from "@/features/knowledge/canvas/pasted-content";

const picture = `${"a".repeat(32)}.png`;

function answering(status: number, type: string, body: string): typeof fetch {
  return (() =>
    Promise.resolve(
      new Response(body, { status, headers: { "Content-Type": type } }),
    )) as unknown as typeof fetch;
}

test("a missing editor is told apart from a failing one", async () => {
  expect(readManifest(answering(404, "text/plain", ""))).rejects.toBeInstanceOf(
    EditorNotInstalledError,
  );
  expect(readManifest(answering(200, "text/html", "<html>"))).rejects.toBeInstanceOf(
    EditorNotInstalledError,
  );
  expect(readManifest(answering(503, "text/plain", ""))).rejects.not.toBeInstanceOf(
    EditorNotInstalledError,
  );
});

test("the manifest may only name files of the editor itself", async () => {
  const manifest = (entry: string) =>
    answering(200, "application/json", JSON.stringify({ version: "1", entry, style: "a.css" }));
  expect((await readManifest(manifest("editor-1.js"))).entry).toBe("editor-1.js");
  expect(readManifest(manifest("//evil.example/x.js"))).rejects.toThrow("file name");
  expect(readManifest(manifest("../../x.js"))).rejects.toThrow("file name");
});

test("pictures are addresses on screen and names in storage, also inside tables", () => {
  const image = { type: "image", value: picture };
  const data: CanvasData = {
    main: [image, { type: "table", value: "", trList: [{ tdList: [{ value: [{ ...image }] }] }] }],
    footnotes: { n1: [{ ...image }] },
  };
  const shown = withPictureUrls(data, "/media/");
  expect(shown.main[0]?.value).toBe(`/media/${picture}`);
  expect(toStored({ version: "1", data: shown }, {}).data).toEqual(data);
  expect(data.main[0]?.value).toBe(picture);
});

test("parts the server does not know are not sent", () => {
  const data = { main: [], graffiti: [] } as CanvasData;
  expect(toStored({ version: "1", data }, {}).data).toEqual({ main: [] });
});

test("only web addresses become links", () => {
  expect(linkAddress("contoh.id/sop")).toBe("https://contoh.id/sop");
  expect(linkAddress(" http://contoh.id ")).toBe("http://contoh.id/");
  for (const bad of ["", "javascript:alert(1)", "data:text/html,x", "mailto:a@b.id"]) {
    expect(linkAddress(bad)).toBeNull();
  }
});

test("sizes and scale", () => {
  expect(pointsOf(14.667)).toBe(11);
  expect(fittedScale(344, 794)).toBe(0.43);
  expect(fittedScale(2000, 794)).toBe(1);
});

test("plain text keeps its lines", () => {
  expect(pastedElements("", "satu\r\ndua")).toEqual([{ value: "satu\ndua" }]);
  expect(pastedElements("", "")).toEqual([]);
  expect(pastedElements("", "a\u0000b\u0007\tc")).toEqual([{ value: "ab\tc" }]);
  expect(pastedElements("", "\u0000")).toEqual([]);
});
