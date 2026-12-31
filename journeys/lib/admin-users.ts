import type { Locator, Page } from "@playwright/test";
import { chooseDivision } from "./division";
import { expect, type Journey } from "./journey";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type NewUser = {
  name: string;
  email: string;
  supervisorIn?: readonly string[];
  staffIn?: readonly string[];
  teams?: readonly string[];
};

export function newUserIdentity(j: Journey, tag: string): { name: string; email: string } {
  const stamp = j.uid("user").replace(/^JRN user /, "");
  return {
    email: `jrn-${tag.toLowerCase()}-${stamp}-${j.project}@palemo.test`,
    name: `JRN user ${tag} ${stamp} ${j.project}`,
  };
}

export function usersList(page: Page): Locator {
  return page.getByRole("table", { name: "Pengguna" }).or(page.getByRole("list", { name: "Pengguna" })).first();
}

export function userRow(page: Page, email: string): Locator {
  const list = usersList(page);
  return list.getByRole("row").or(list.getByRole("listitem")).filter({ hasText: email });
}

export async function openUsers(j: Journey): Promise<void> {
  await j.nav("Pengguna");
  await expect(j.page.getByRole("main").getByRole("heading", { level: 1, name: "Pengguna" })).toBeVisible();
}

export async function searchUser(page: Page, email: string): Promise<Locator> {
  const search = page.getByRole("search", { name: "Filter pengguna" }).getByRole("searchbox", { name: "Cari" });
  if ((await search.inputValue()) !== email) await search.fill(email);
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe(email);
  await expect(userRow(page, email)).toHaveCount(1);
  return userRow(page, email);
}

async function pickOptions(j: Journey, dialog: Locator, label: string, values: readonly string[]) {
  const page = j.page;
  const name = new RegExp(`^${escape(label)}`);
  for (const value of values) {
    const field = dialog.getByRole("combobox", { name }).first();
    await field.click();
    const drawer = page.getByRole("dialog", { name: label, exact: true });
    const search = j.isMobile ? drawer.getByRole("combobox", { name }) : field;
    await search.fill(value);
    await page.getByRole("option", { name: new RegExp(`^${escape(value)}\\b`) }).first().click();
    if (j.isMobile) {
      if (await drawer.isVisible()) await drawer.getByRole("button", { name: "Selesai" }).click();
      await expect(drawer).toBeHidden();
    } else {
      const open = dialog.getByRole("combobox", { name, expanded: true });
      if (await open.count()) await open.first().press("Escape");
    }
    await expect(dialog.getByRole("button", { name: `Hapus ${value}`, exact: true })).toBeVisible();
  }
}

export async function addUser(j: Journey, user: NewUser): Promise<Locator> {
  const page = j.page;
  await page.getByRole("main").getByRole("button", { name: "Tambah pengguna" }).first().click();
  const dlg = page.getByRole("dialog", { name: "Tambah pengguna" });
  await dlg.getByRole("textbox", { name: /^Nama lengkap/ }).fill(user.name);
  await dlg.getByRole("textbox", { name: /^Email kerja/ }).fill(user.email);
  await expect(dlg.getByRole("combobox", { name: /^Peran organisasi/ })).toHaveText(/Tidak ada/);
  await pickOptions(j, dlg, "Supervisor di", user.supervisorIn ?? []);
  await pickOptions(j, dlg, "Staff di", user.staffIn ?? []);
  await pickOptions(j, dlg, "Tim", user.teams ?? []);
  await dlg.getByRole("button", { name: "Tambah pengguna" }).click();
  await expect(dlg).toBeHidden();
  return searchUser(page, user.email);
}

export async function openDivisionSetup(j: Journey, name: string): Promise<void> {
  const main = j.page.getByRole("main");
  await j.nav("Divisi");
  await expect(main.getByRole("heading", { level: 1, name: "Divisi", exact: true })).toBeVisible();
  await main.getByRole("search", { name: "Filter divisi" }).getByRole("searchbox", { name: "Cari" }).fill(name);
  await divisionsList(j.page).getByRole("link", { name, exact: true }).click();
  await expect(main.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
}

export function divisionsList(page: Page): Locator {
  return page.getByRole("main").getByRole("table", { name: "Divisi" }).or(page.getByRole("main").getByRole("list", { name: "Divisi" })).first();
}

export function memberRow(page: Page, name: string): Locator {
  const list = page.getByRole("main").getByRole("table", { name: "Anggota" }).or(page.getByRole("main").getByRole("list", { name: "Anggota" })).first();
  return list.getByRole("row").or(list.getByRole("listitem")).filter({ has: page.getByRole("button", { name: `Aksi untuk ${name}`, exact: true }) });
}

export async function openMembers(j: Journey, division: string): Promise<void> {
  await j.nav("Anggota");
  await expect(j.page.getByRole("main").getByRole("heading", { level: 1, name: "Anggota" })).toBeVisible();
  await chooseDivision(j.page, division);
}

export async function openTeams(page: Page): Promise<Locator> {
  const teams = page.getByRole("main").getByRole("region", { name: "Tim" });
  await expect(teams).toBeVisible();
  return teams;
}

export async function openTeam(page: Page, team: string): Promise<Locator> {
  const teams = await openTeams(page);
  const search = teams.getByRole("searchbox", { name: "Cari" });
  if (await search.isVisible().catch(() => false)) await search.fill(team);
  await teams.getByRole("table", { name: "Tim" }).getByRole("link", { name: team, exact: true }).click();
  const dlg = page.getByRole("dialog", { name: team, exact: true });
  await expect(dlg).toBeVisible();
  return dlg;
}

export async function signOut(j: Journey): Promise<void> {
  await j.account(/^(Keluar|Sign out)$/);
  await expect(j.page.getByRole("heading", { level: 1, name: /^(Sign in|Masuk)$/ })).toBeVisible();
}

export function auditEvents(page: Page): Locator {
  const name = /^Peristiwa audit/;
  return page.getByRole("table", { name }).or(page.getByRole("list", { name })).first();
}

export function auditRows(page: Page): Locator {
  const events = auditEvents(page);
  return events.getByRole("row").or(events.getByRole("listitem")).filter({ has: page.getByRole("link") });
}

export function auditDialog(page: Page): Locator {
  return page.getByRole("dialog").filter({ has: page.getByRole("term").filter({ hasText: "ID entitas" }) });
}
