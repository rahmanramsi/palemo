import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { dropPeople, pickPeople } from "../lib/people";

const INHERITED_SOP = "E2EB SOP sz5e";
const EXTRA_SOP = "E2EB SOP odit A";
const STAFF_DIVISION = "Operations";

test("J-W1 Membaca SOP warisan KPI dari task dan menautkan SOP lain", { tag: "@mobile" }, async ({ j, page }) => {
  const objective = `${j.uid("objective W1")} ${j.project}`;
  const kpi = `${objective} · KPI`;
  const task = `${objective} · task`;
  const main = page.getByRole("main");
  const standards = main.getByRole("region", { name: "Standards" });
  const standardsEntry = (title: string) => standards.getByRole("listitem").filter({ has: page.getByRole("link", { name: title, exact: true }) });

  async function signOut() {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  }

  await j.login("supervisor");

  await j.step(1, "Supervisor membuat objective JRN dan KPI dengan PIC Dev Staff", async () => {
    await page.getByRole("button", { name: "Create objective", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Create objective" });
    await dialog.getByRole("textbox", { name: /Objective name/ }).fill(objective);
    await dialog.getByRole("combobox", { name: /^Mission/ }).click();
    await page.getByRole("option", { name: /Layanan andal/ }).click();
    await dialog.getByRole("button", { name: "Create objective" }).click();
    await expect(main.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    await main.getByRole("region", { name: "KPIs" }).getByRole("link", { name: "Add KPI" }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: "Add KPI" })).toBeVisible();
    await main.getByRole("textbox", { name: /^KPI name/ }).fill(kpi);
    await main.getByRole("textbox", { name: "Unit" }).fill("%");
    await main.getByRole("textbox", { name: "Starting value" }).fill("0");
    await main.getByRole("textbox", { name: "Target" }).fill("100");
    await pickPeople(j, main, "Person in charge", ["Dev Staff"]);
    await main.getByRole("button", { name: "Add KPI", exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: objective })).toBeVisible();
  });

  await j.step(2, `Detail KPI › Knowledge: tautkan SOP "${INHERITED_SOP}"`, async () => {
    await main.getByRole("region", { name: "KPIs" }).getByRole("link", { name: kpi, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    const knowledge = main.getByRole("region", { name: "Knowledge", exact: true });
    await expect(knowledge).toHaveCount(0);
    await main.getByRole("button", { name: "Link knowledge" }).click();
    await pickKnowledge(page, knowledge, INHERITED_SOP, j.isMobile);
    await expect(knowledge.getByRole("link", { name: INHERITED_SOP, exact: true })).toBeVisible();
  });

  await j.step(3, "Detail KPI › Tasks › Create task untuk Dev Staff, lalu keluar", async () => {
    await main.getByRole("button", { name: "Create task", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(task);
    await pickPeople(j, dialog, "PIC", ["Dev Staff"]);
    await dropPeople(dialog, ["Dev Supervisor"]);
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await dialog.getByRole("button", { name: "Choose date" }).click();
    await page.getByRole("button", { name: /^Today, / }).click();
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await expect(main.getByRole("region", { name: "Tasks" }).getByText(task)).toBeVisible();
    await signOut();
    await expect(page.getByRole("region", { name: "Notifications" }).getByText(task)).toHaveCount(0);
  });

  await j.login("staff");

  await j.step(4, "Staff membuka task KPI dari My work: Standards berisi SOP warisan \"From KPI\"", async () => {
    await main.getByRole("searchbox", { name: "Search" }).fill(task);
    const card = main.getByRole("region", { name: "Tasks", exact: true }).getByRole("article").filter({ hasText: task });
    await expect(card.getByText(kpi)).toBeVisible();
    await card.getByRole("link", { name: task }).click();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    const inherited = standardsEntry(INHERITED_SOP);
    await expect(inherited.getByText("From KPI")).toBeVisible();
    await expect(inherited.getByText("SOP", { exact: true })).toBeVisible();
    await expect(inherited.getByRole("button", { name: `Unlink ${INHERITED_SOP}` })).toHaveCount(0);
  });

  await j.step(5, "Buka SOP warisan: tampilan baca berisi judul dan isi, tanpa editor", async () => {
    await standardsEntry(INHERITED_SOP).getByRole("link", { name: INHERITED_SOP, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: INHERITED_SOP })).toBeVisible();
    const body = main.getByRole("article").locator(":is(p, li):not(nav *)");
    await expect(body.filter({ hasText: /\S{3,}/, visible: true }).first()).toBeVisible();
    await expect(main.getByText(/^(No text yet|No preview for this document)$/)).toHaveCount(0);
    await expect(page.locator('iframe[src*="/editor/"]')).toHaveCount(0);
    await expect(main.getByRole("group", { name: "Used in" }).getByText(kpi)).toBeVisible();
  });

  await j.step(6, "Kembali ke task; Link knowledge hanya menawarkan dokumen divisinya, tautkan SOP lain", async () => {
    await j.nav("My work");
    await main.getByRole("searchbox", { name: "Search" }).fill(task);
    await main.getByRole("region", { name: "Tasks", exact: true }).getByRole("link", { name: task }).click();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    await standards.getByRole("button", { name: "Link knowledge" }).click();
    const offered = await knowledgeOptions(page, standards, "SOP", j.isMobile);
    expect(offered.length, "the picker offers SOPs").toBeGreaterThan(0);
    for (const option of offered) expect(option, "only knowledge visible to the staff's division").toMatch(new RegExp(` · ${STAFF_DIVISION}$`));
    expect(offered.some((o) => o.startsWith(`${INHERITED_SOP} ·`)), "the inherited SOP is not offered twice").toBe(false);
    await page.getByRole("option", { name: new RegExp(`^${EXTRA_SOP} · SOP · `) }).click();
    await expect(standardsEntry(EXTRA_SOP)).toBeVisible();
    await expect(standardsEntry(EXTRA_SOP).getByText("From KPI")).toHaveCount(0);
  });

  await j.step(7, "Muat ulang: SOP warisan dan SOP tambahan tetap di Standards, lalu keluar", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    await expect(standardsEntry(INHERITED_SOP).getByText("From KPI")).toBeVisible();
    await expect(standardsEntry(EXTRA_SOP)).toBeVisible();
    await signOut();
  });

  await j.login("supervisor");

  await j.step(8, "Supervisor membuka task yang sama dari objective › KPI › Tasks: kedua SOP terlihat", async () => {
    await main.getByRole("link", { name: objective, exact: true }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    await main.getByRole("region", { name: "KPIs" }).getByRole("link", { name: kpi, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await main.getByRole("region", { name: "Tasks" }).getByRole("link", { name: task }).click();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    await expect(standardsEntry(INHERITED_SOP).getByText("From KPI")).toBeVisible();
    await expect(standardsEntry(EXTRA_SOP)).toBeVisible();
  });
});

async function knowledgeSearchBox(page: Page, section: Locator, isMobile: boolean): Promise<Locator> {
  const inline = section.getByRole("combobox", { name: "Knowledge to link" });
  if (!isMobile) return inline;
  const sheet = page.getByRole("dialog", { name: "Knowledge to link" });
  const opened = await sheet.waitFor({ state: "visible", timeout: 3000 }).then(() => true, () => false);
  if (!opened) await inline.click();
  return sheet.getByRole("combobox", { name: "Knowledge to link" });
}

async function knowledgeOptions(page: Page, section: Locator, query: string, isMobile: boolean): Promise<string[]> {
  const box = await knowledgeSearchBox(page, section, isMobile);
  await box.fill(query);
  const options = page.getByRole("option");
  await expect(options.first()).toBeVisible();
  await page.waitForTimeout(600);
  return (await options.allInnerTexts()).map((s) => s.replace(/\s+/g, " ").trim());
}

async function pickKnowledge(page: Page, section: Locator, title: string, isMobile: boolean) {
  const box = await knowledgeSearchBox(page, section, isMobile);
  await box.fill(title);
  await page.getByRole("option", { name: new RegExp(`^${title} · `) }).click();
}
