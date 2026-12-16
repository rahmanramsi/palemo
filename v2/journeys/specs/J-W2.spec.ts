import type { Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import {
  closeEditor,
  closeSheet,
  documentText,
  expectSaved,
  expectViewing,
  moreAction,
  newDocument,
  openInfo,
  openVersionHistory,
  renameDocument,
  shareDocument,
  startEditing,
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
  async function expectUsedInKpi() {
    const info = await openInfo(page);
    await expect(info.getByRole("group", { name: "Used in" }).getByRole("link", { name: KPI })).toBeVisible();
    await closeSheet(page, info);
  }

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(1, "Knowledge › New document › SOP: judul, tulis isi, tutup editor, Share › Publish", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "SOP");
    await renameDocument(page, title);
    await typeInDocument(j, page, first, { append: true });
    await expectSaved(page);
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
    const draftInfo = await openInfo(page);
    await expect(draftInfo.getByText("SOP", { exact: true }).first()).toBeVisible();
    await expect(draftInfo.getByText("Operations", { exact: true }).first()).toBeVisible();
    await closeSheet(page, draftInfo);
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await expectViewing(page, title);
    await expect(documentText(page)).toContainText(first);
    const info = await openInfo(page);
    await expect(info.getByText("Division Operations", { exact: true })).toBeVisible();
    await closeSheet(page, info);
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
    await expectUsedInKpi();
  });

  await j.step(3, `Edit: tambah "${second}", tutup editor (versi 2)`, async () => {
    await startEditing(page, title);
    await typeInDocument(j, page, second, { append: true });
    await expectSaved(page);
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await expectViewing(page, title);
    await expect(documentText(page)).toContainText(second);
    await expectCurrentVersion(page, 2);
    await closeEditor(j, page);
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
    await expectViewing(page, title);
  });

  await j.step(7, "Viewing: isi versi 2, versi terkini Version 2; tetap setelah muat ulang", async () => {
    await expectVersionTwo(page, first, second);
    await j.reload();
    await expectViewing(page, title);
    await expectVersionTwo(page, first, second);
    await expectUsedInKpi();
  });
});

async function expectCurrentVersion(page: Page, number: number) {
  const sheet = await openVersionHistory(page);
  const current = sheet.getByRole("listitem").filter({ hasText: "Current" });
  await expect(current.getByRole("link")).toHaveText(`Version ${number}`);
  await expect(sheet.getByRole("listitem")).toHaveCount(number);
  await closeSheet(page, sheet);
}

async function expectVersionTwo(page: Page, first: string, second: string) {
  await expect(documentText(page)).toContainText(first);
  await expect(documentText(page)).toContainText(second);
  await expectCurrentVersion(page, 2);
}
