import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { i18n, type MessageDescriptor } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import type { ImportIssue } from "../src/api/generated/model/importIssue";
import { ImportIssueCode } from "../src/api/generated/model/importIssueCode";
import { byCode as problemMessages } from "../src/api/problem-codes";
import { SessionProvider } from "../src/app/session";
import { IssueText } from "../src/features/objective-import/components/issue-text";
import { importIssueTexts } from "../src/features/objective-import/issue-texts";

const RAW_API_TEXT = "raw text from the API";
const codes = Object.values(ImportIssueCode);

function indonesianCatalog(): Map<string, string> {
  const source = readFileSync(new URL("../src/locales/id/messages.po", import.meta.url), "utf8");
  const text = (quoted: string) =>
    [...quoted.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`)).join("");
  const entry = /^msgid ((?:"[^\n]*"\n)+)msgstr ((?:"[^\n]*"\n?)+)/gm;
  return new Map([...source.matchAll(entry)].map((m) => [text(m[1]!), text(m[2]!)]));
}

const indonesian = indonesianCatalog();
const translated = (d: MessageDescriptor) => indonesian.get(d.message ?? "") ?? "";

function shown(code: ImportIssueCode, value: string | null): string {
  i18n.loadAndActivate({ locale: "en", messages: {} });
  const issue: ImportIssue = {
    severity: "error",
    code,
    value,
    sheet: "KPI Detail",
    row: 4,
    column: "C",
    field: null,
    message: RAW_API_TEXT,
  };
  return renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={new QueryClient()}>
        <SessionProvider>
          <IssueText issue={issue} />
        </SessionProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
}

describe("import issue texts", () => {
  test("every code has its own English and Indonesian text", () => {
    expect(Object.keys(importIssueTexts).sort()).toEqual([...codes].sort());
    const labels = codes.map((code) => importIssueTexts[code]("x").label);
    expect(new Set(labels.map((l) => l.message)).size).toBe(codes.length);
    const all = codes.flatMap((code) => {
      const { label, help } = importIssueTexts[code]("x");
      return help ? [label, help] : [label];
    });
    expect(all.filter((d) => translated(d) === "").map((d) => d.message)).toEqual([]);
    const conversational = /\b(?:anda|dulu|silakan|(?!hanya\b|punya\b)\w+nya)\b/iu;
    expect(all.map(translated).filter((text) => conversational.test(text))).toEqual([]);
  });

  test("never shows the text of the API", () => {
    for (const code of codes) {
      expect(shown(code, "Roti")).not.toContain(RAW_API_TEXT);
      expect(shown(code, null)).not.toContain(RAW_API_TEXT);
    }
    const newerCode = "code_of_a_newer_api" as ImportIssueCode;
    expect(shown(newerCode, null)).toContain("Unknown problem in the file");
  });

  test("shows the detail that finds the problem", () => {
    expect(shown("unknown_objective", "Toko ramai")).toContain("Objective not found: Toko ramai");
    expect(shown("objective_name_too_long", "200")).toContain("Objective exceeds 200 characters");
    expect(shown("sheet_too_many_rows", "2000")).toContain("More than 2,000 rows");
    expect(shown("target_equals_baseline", "12.5%")).toContain("starting value: 12.5%");
    expect(shown("year_mismatch", "2026")).toContain("Year in file: 2026");
    expect(shown("kpi_row_duplicate", "7")).toContain("Same KPI as row 7");
  });

  test("every reason a file is refused has a text", () => {
    const refused = Object.entries(problemMessages).filter(([code]) => code.startsWith("import_"));
    expect(refused.map(([code]) => code).sort()).toEqual([
      "import_data_too_big",
      "import_file_empty",
      "import_file_encrypted",
      "import_file_invalid",
      "import_file_too_big",
      "import_has_errors",
    ]);
    expect(refused.filter(([, d]) => translated(d) === "")).toEqual([]);
  });
});
