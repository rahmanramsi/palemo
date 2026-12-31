import { definitionOf } from "../lib/facts";
import { expect, test } from "../lib/journey";
import {
  chooseKnowledgeFilter,
  closeDocument,
  closePanel,
  documentText,
  expectEditable,
  expectReadOnly,
  expectSaved,
  knowledgeChip,
  knowledgeRow,
  newDocument,
  openDocument,
  openPanel,
  renameDocument,
  shareDocument,
  typeInDocument,
} from "../lib/knowledge";

const OTHER_DIVISION_STAFF_EMAIL = "e2eb.staff2@palemo.test";
const OTHER_DIVISION_STAFF_LABEL = "Staff divisi lain";
const SHARED_WITH_OTHER_TEAM = "E2EB Manager shared note";

test("J-W8 Supervisor menulis knowledge untuk divisinya; divisi lain tidak melihatnya", async ({ j, page }) => {
  const title = `${j.uid("panduan divisi")} ${j.project}`;
  const body = "JRN panduan khusus Operations";
  const main = page.getByRole("main");

  async function signOut() {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  }

  async function searchKnowledge(query: string) {
    await j.nav("Knowledge");
    await expect(page.getByRole("heading", { level: 1, name: "Knowledge" })).toBeVisible();
    await main.getByRole("searchbox", { name: "Search" }).fill(query);
    await j.settle(600);
  }

  async function showSharedWithMe() {
    await chooseKnowledgeFilter(page, "Source", "Shared with me");
    await j.settle(600);
  }

  await j.login("supervisor", { as: "Penulis knowledge (Supervisor)" });

  await j.step(1, "Knowledge › New document › Guide: judul, tulis isi, tutup dokumen", async () => {
    await j.nav("Knowledge");
    await newDocument(page, "Guide");
    await renameDocument(page, title);
    await typeInDocument(page, body, { append: true });
    await expectSaved(page);
    await closeDocument(j, page);
    await openDocument(page, title);
    await expectEditable(page, title);
    const info = await openPanel(page, "Info");
    await expect(definitionOf(info, "Kind")).toHaveText(/^Guide · /);
    await expect(info.getByText("Operations", { exact: true }).first()).toBeVisible();
    await expect(info.getByText("Only you", { exact: true })).toBeVisible();
    await closePanel(info);
  });

  await j.step(2, "Publish ke divisi Operations; status \"Division Operations\" tetap setelah muat ulang, lalu keluar", async () => {
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await j.reload();
    await expectEditable(page, title);
    await expect(documentText(page)).toContainText(body);
    const info = await openPanel(page, "Info");
    await expect(info.getByText("Division Operations", { exact: true })).toBeVisible();
    await expect(info.getByText("Only you", { exact: true })).toHaveCount(0);
    await closePanel(info);
    await closeDocument(j, page);
    await signOut();
  });

  await j.login("staff", { as: "Staff Operations" });

  await j.step(3, "Staff Operations mencari judulnya di Knowledge dan membacanya, lalu keluar", async () => {
    await searchKnowledge(title);
    await expect(knowledgeRow(page, title)).toBeVisible();
    await openDocument(page, title);
    await expectReadOnly(page, title);
    await expect(documentText(page)).toContainText(body);
    await closeDocument(j, page);
    await signOut();
  });

  await j.login("staff", { as: OTHER_DIVISION_STAFF_LABEL, email: OTHER_DIVISION_STAFF_EMAIL });

  await j.step(4, "Staff divisi lain: Knowledge › Source: Shared with me menampilkan dokumen yang dibagikan ke timnya, tetapi tidak judul baru itu", async () => {
    await searchKnowledge(SHARED_WITH_OTHER_TEAM);
    await showSharedWithMe();
    await expect(knowledgeRow(page, SHARED_WITH_OTHER_TEAM)).toBeVisible();
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await j.settle(600);
    await expect(knowledgeChip(page, "Source: Shared with me")).toBeVisible();
    await expect(main.getByText(/^No results for “/)).toBeVisible();
    await expect(knowledgeRow(page, title)).toHaveCount(0);
  });

  await j.step(5, "Cari kalimat isi dokumen di Shared with me: tetap tidak ada", async () => {
    await main.getByRole("searchbox", { name: "Search" }).fill(`"${body}"`);
    await j.settle(600);
    await expect(knowledgeChip(page, "Source: Shared with me")).toBeVisible();
    await expect(main.getByText(/^No results for “/)).toBeVisible();
    await expect(knowledgeRow(page, title)).toHaveCount(0);
  });
});
