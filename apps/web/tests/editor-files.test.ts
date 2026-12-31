import { expect, test } from "bun:test";

import { takeFiles } from "../src/shared/editor/files";

const picture = new File(["x"], "rak.png", { type: "image/png" });
const transfer = (files: File[], text?: string) =>
  ({
    types: [...(text === undefined ? [] : ["text/plain"]), "Files"],
    files,
    getData: () => text ?? "",
  }) as unknown as DataTransfer;

function take(data: DataTransfer, source: "paste" | "drop", accepts = true) {
  let stopped = false;
  const got: File[] = [];
  const event = { preventDefault: () => (stopped = true) };
  const taken = takeFiles(event, data, source, accepts ? (files) => got.push(...files) : undefined);
  return { taken, stopped, got };
}

test("a pasted or dropped picture goes to the attachments", () => {
  for (const source of ["paste", "drop"] as const) {
    expect(take(transfer([picture]), source)).toEqual({
      taken: true,
      stopped: true,
      got: [picture],
    });
  }
});

test("a file copied in the file manager carries only its name as text", () => {
  expect(take(transfer([picture], "rak.png"), "paste").got).toEqual([picture]);
  expect(take(transfer([picture], "/foto/rak.png\n"), "paste").got).toEqual([picture]);
});

test("text copied with a picture of itself stays text", () => {
  expect(take(transfer([picture], "Isi sel"), "paste")).toEqual({
    taken: false,
    stopped: false,
    got: [],
  });
});

test("without attachments a dropped file never replaces the page", () => {
  expect(take(transfer([picture]), "drop", false)).toEqual({ taken: true, stopped: true, got: [] });
  expect(take(transfer([picture]), "paste", false).stopped).toBe(false);
});
