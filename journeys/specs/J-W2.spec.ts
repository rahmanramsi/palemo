import type { Page } from "@playwright/test";
import { definitionOf } from "../lib/facts";
import { expect, test } from "../lib/journey";
import {
  closeDocument,
  closePanel,
  documentText,
  expectEditable,
  expectSaved,
  newDocument,
  openDocument,
  openPanel,
  renameDocument,
  shareDocument,
  storedLinks,
  typeInDocument,
} from "../lib/knowledge";

test("J-W2 Menerbitkan SOP dan memperbaruinya untuk tim", async ({ j, page }) => {
  const title = `${j.uid("SOP")} ${j.project}`;
  const task = `${j.uid("task SOP")} ${j.project}`;
  const first = "JRN langkah pertama";
  const second = "JRN langkah kedua";
  const main = page.getByRole("main");
  let taskAddress = "";

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(1, "Buat task JRN yang akan dirujuk SOP, buka, dan catat alamatnya", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(task);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await page.getByRole("dialog", { name: `Task “${task}” created` }).getByRole("button", { name: "Open task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    await expect(page).toHaveURL(/\/tasks\//);
    const { origin, pathname } = new URL(page.url());
    taskAddress = origin + pathname;
  });

  await j.step(2, "Knowledge › New document › SOP: judul, tulis isi, tutup dokumen, Publish", async () => {
    await j.nav("Knowledge");
    await newDocument(page, "SOP");
    await renameDocument(page, title);
    await typeInDocument(page, first, { append: true });
    await expectSaved(page);
    await closeDocument(j, page);
    await openDocument(page, title);
    await expectEditable(page, title);
    const draftInfo = await openPanel(page, "Info");
    await expect(definitionOf(draftInfo, "Kind")).toHaveText(/^SOP · /);
    await expect(draftInfo.getByText("Operations", { exact: true }).first()).toBeVisible();
    await closePanel(draftInfo);
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await closeDocument(j, page);
    await openDocument(page, title);
    await expectEditable(page, title);
    await expect(documentText(page)).toContainText(first);
    const info = await openPanel(page, "Info");
    await expect(info.getByText("Division Operations", { exact: true })).toBeVisible();
    await closePanel(info);
  });

  await j.step(3, `Langsung tambah "${second}", tautkan ke alamat task (Ctrl+K), tutup dokumen (versi 2)`, async () => {
    await typeInDocument(page, second, { append: true });
    await linkLine(page, second, taskAddress);
    await closeDocument(j, page);
    await openDocument(page, title);
    await expectEditable(page, title);
    await expect(documentText(page)).toContainText(second);
    await expect(documentText(page).getByRole("link", { name: second })).toHaveAttribute("href", endsWith(new URL(taskAddress).pathname));
    await expectCurrentVersion(page, 2);
    await closeDocument(j, page);
  });

  await j.step(4, "Penulis keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor");

  await j.step(5, "Supervisor: Knowledge › cari judul › buka: isi sesi ubah tampil, versi terkini Version 2", async () => {
    await j.nav("Knowledge");
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await openDocument(page, title);
    await expectEditable(page, title);
    await expectEditedVersion(page, first, second);
  });

  await j.step(6, "Muat ulang: isi dan versi tetap", async () => {
    await j.reload();
    await expectEditable(page, title);
    await expectEditedVersion(page, first, second);
  });

  await j.step(7, "Ctrl+klik tautan di teks: task terbuka di aplikasi pada tab yang sama", async () => {
    const pages = page.context().pages().length;
    await documentText(page).getByRole("link", { name: second }).click({ modifiers: ["ControlOrMeta"] });
    await expect(page).toHaveURL(/\/tasks\//, { timeout: 30_000 });
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    expect(page.context().pages()).toHaveLength(pages);
  });
});

const endsWith = (pathname: string) => new RegExp(`${pathname}$`);

async function linkLine(page: Page, line: string, address: string) {
  await documentText(page).getByText(line, { exact: true }).click({ clickCount: 3 });
  await page.keyboard.press("ControlOrMeta+K");
  const field = page.getByRole("textbox", { name: "Link address" });
  await field.fill(address);
  await field.press("Enter");
  await expect(field).toBeHidden();
  await expectSaved(page);
  expect(await storedLinks(page)).toEqual([expect.stringMatching(endsWith(new URL(address).pathname))]);
}

async function expectCurrentVersion(page: Page, number: number) {
  const panel = await openPanel(page, "Version history");
  const current = panel.getByRole("listitem").filter({ hasText: "Current" });
  await expect(current.getByRole("link", { name: new RegExp(`^Version ${number}\\b`) })).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveCount(number);
  await closePanel(panel);
}

async function expectEditedVersion(page: Page, first: string, second: string) {
  await expect(documentText(page)).toContainText(first);
  await expect(documentText(page)).toContainText(second);
  await expectCurrentVersion(page, 2);
}
