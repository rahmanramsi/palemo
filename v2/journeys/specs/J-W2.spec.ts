import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import {
  closeEditor,
  closeSheet,
  expectSaved,
  moreAction,
  newDocument,
  openVersionHistory,
  renameDocument,
  shareDocument,
  titleBox,
  typeInDocument,
} from "../lib/knowledge";

const KPI = "Tiket selesai tepat waktu";
const OBJECTIVE = "Menjaga layanan operasional tepat waktu";

test("J-W2 Menerbitkan SOP tertaut KPI dan memperbaruinya untuk tim", async ({ j, page }) => {
  const title = `${j.uid("SOP")} ${j.project}`;
  const task = `${j.uid("task SOP")} ${j.project}`;
  const first = "JRN langkah pertama";
  const second = "JRN langkah kedua";
  const main = page.getByRole("main");
  const usedIn = main.getByRole("group", { name: "Used in" });

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(1, "Knowledge › New document › SOP: judul, tulis isi, tutup editor, Share › Publish", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "SOP");
    await renameDocument(page, title);
    await typeInDocument(j, page, first, { append: true });
    await expectSaved(page);
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText(first)).toBeVisible();
    await expect(main.getByText("SOP", { exact: true }).first()).toBeVisible();
    await expect(main.getByText("Operations", { exact: true }).first()).toBeVisible();
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await expect(main.getByText("Division Operations", { exact: true }).filter({ visible: true })).toBeVisible();
  });

  await j.step(2, `More actions › Link to work: KPI "${KPI}" 2026`, async () => {
    await moreAction(page, "Link to work");
    const dialog = page.getByRole("dialog", { name: "Add link" });
    await expect(dialog.getByRole("combobox", { name: "Type" })).toContainText("KPI");
    const kpiBox = dialog.getByRole("combobox", { name: "KPI" });
    await kpiBox.click();
    await page.getByRole("combobox", { name: "KPI" }).last().fill(KPI);
    await page.getByRole("option", { name: `${KPI} · ${OBJECTIVE} 2026` }).click();
    await expect(dialog).toBeHidden();
    await expect(usedIn.getByRole("link", { name: KPI })).toBeVisible();
  });

  await j.step(3, `Edit: tambah "${second}", tutup editor (versi 2)`, async () => {
    await main.getByRole("link", { name: "Edit", exact: true }).click();
    await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
    await typeInDocument(j, page, second, { append: true });
    await expectSaved(page);
    await closeEditor(j, page);
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText(second)).toBeVisible();
    await expectCurrentVersion(page, 2);
  });

  await j.step(4, "Penulis keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor");

  await j.step(5, `Supervisor: My division › objective › KPI "${KPI}": SOP ada di Knowledge`, async () => {
    const objectiveRow = main.getByRole("region", { name: /^Mission \d+ · Layanan andal/ }).getByRole("link", { name: OBJECTIVE, exact: true });
    await objectiveRow.click();
    await expect(main.getByRole("heading", { level: 1, name: OBJECTIVE })).toBeVisible();
    await main.getByRole("region", { name: "KPIs" }).getByRole("link", { name: KPI, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: KPI })).toBeVisible();
    await expect(main.getByRole("region", { name: "Knowledge", exact: true }).getByRole("link", { name: title })).toBeVisible();
  });

  await j.step(6, "Buat task di KPI itu: Standards menampilkan SOP \"From KPI\"", async () => {
    await main.getByRole("button", { name: "Create task", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(task);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await main.getByRole("region", { name: "Tasks" }).getByRole("link", { name: task }).click();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    const entry = main.getByRole("region", { name: "Standards" }).getByRole("listitem").filter({ has: page.getByRole("link", { name: title }) });
    await expect(entry.getByText("From KPI")).toBeVisible();
    await entry.getByRole("link", { name: title }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });

  await j.step(7, "Tampilan baca: isi versi 2, versi terkini Version 2; tetap setelah muat ulang", async () => {
    await expectVersionTwo(page, main, first, second);
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expectVersionTwo(page, main, first, second);
    await expect(usedIn.getByRole("link", { name: KPI })).toBeVisible();
    await expect(page.locator('iframe[src*="/editor/"]')).toHaveCount(0);
  });
});

async function expectCurrentVersion(page: Page, number: number) {
  const sheet = await openVersionHistory(page);
  const current = sheet.getByRole("listitem").filter({ hasText: "Current" });
  await expect(current.getByRole("link")).toHaveText(`Version ${number}`);
  await expect(sheet.getByRole("listitem")).toHaveCount(number);
  await closeSheet(page, sheet);
}

async function expectVersionTwo(page: Page, main: Locator, first: string, second: string) {
  await expect(main.getByText(first)).toBeVisible();
  await expect(main.getByText(second)).toBeVisible();
  await expectCurrentVersion(page, 2);
}
