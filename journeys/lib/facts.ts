import { expect, type Locator } from "@playwright/test";
import { escapeRe } from "./division";

export function definitionOf(scope: Locator, term: string | RegExp): Locator {
  const name = typeof term === "string" ? new RegExp(`^${escapeRe(term)}$`) : term;
  return scope.getByRole("term").filter({ hasText: name }).first().locator("xpath=following-sibling::*[self::dd or @role='definition'][1]");
}

export function peopleOf(scope: Locator, term: string | RegExp): Locator {
  return definitionOf(scope, term).getByRole("listitem").locator("bdi");
}

export async function cellUnder(table: Locator, row: Locator, header: string): Promise<Locator> {
  const headers = table.getByRole("columnheader");
  await expect(headers.filter({ hasText: new RegExp(`^${escapeRe(header)}$`) })).toHaveCount(1);
  const index = (await headers.allTextContents()).findIndex((text) => text.trim() === header);
  return row.locator("th, td").nth(index);
}
