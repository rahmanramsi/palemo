import type { Page } from "@playwright/test";
import { expect, type Journey } from "./journey";

export async function createDivisionWithSupervisor(j: Journey, division: string, supervisor: string): Promise<void> {
  const page = j.page;
  const main = page.getByRole("main");
  await page.getByRole("button", { name: "Buat divisi" }).click();
  const create = page.getByRole("dialog", { name: "Buat divisi", exact: true });
  await create.getByRole("textbox", { name: /^Nama divisi/ }).fill(division);
  await create.getByRole("button", { name: "Buat divisi" }).click();
  await expect(create).toBeHidden();
  const heading = main.getByRole("heading", { level: 1, name: division });
  if (!(await heading.isVisible())) {
    await main.getByRole("searchbox", { name: "Cari" }).fill(division);
    await main.getByRole("table", { name: "Divisi" }).getByRole("link", { name: division, exact: true }).click();
  }
  await expect(heading).toBeVisible();
  await main.getByRole("navigation", { name: "Divisi" }).getByRole("link", { name: "Anggota", exact: true }).click();
  await main.getByRole("button", { name: "Tambah anggota" }).first().click();
  const add = page.getByRole("dialog", { name: "Tambah anggota", exact: true });
  await add.getByRole("combobox", { name: /^Orang/ }).fill(supervisor);
  await page.getByRole("option", { name: new RegExp(`^${supervisor}`) }).first().click();
  await add.getByRole("combobox", { name: "Peran" }).click();
  await page.getByRole("option", { name: "Supervisor", exact: true }).click();
  await add.getByRole("button", { name: "Tambah anggota" }).click();
  await expect(add).toBeHidden();
  await expect(main.getByRole("listitem").or(main.getByRole("row")).filter({ hasText: supervisor }).filter({ hasText: "Supervisor" }).first()).toBeVisible();
  await main.getByRole("button", { name: "Tentang divisi" }).click();
  await expect(main.getByRole("region", { name: "Tentang divisi" }).getByRole("definition").filter({ hasText: supervisor })).toBeVisible();
}

export function divisionNav(page: Page) {
  return page.getByRole("main").getByRole("navigation", { name: "Division" });
}
