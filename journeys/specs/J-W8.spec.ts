import { expect, test } from "../lib/journey";
import {
  chooseKnowledgeFilter,
  closeEditor,
  closeSheet,
  documentText,
  expectSaved,
  expectViewing,
  newDocument,
  openInfo,
  renameDocument,
  shareDocument,
  titleBox,
  typeInDocument,
} from "../lib/knowledge";
import { filterChip } from "../lib/tasks";

const OTHER_DIVISION_STAFF_EMAIL = "e2eb.staff2@palemo.test";
const OTHER_DIVISION_STAFF_LABEL = "Staff divisi lain";
const SHARED_WITH_OTHER_TEAM = "E2EB Manager shared note";

test("J-W8 Supervisor menulis knowledge untuk divisinya; divisi lain tidak melihatnya", async ({ j, page }) => {
  const title = `${j.uid("panduan divisi")} ${j.project}`;
  const body = "JRN panduan khusus Operations";
  const main = page.getByRole("main");
  const knowledgeTable = main.getByRole("table", { name: "Knowledge" }).or(main.getByRole("list", { name: "Knowledge" })).first();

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

  await j.step(1, "Knowledge › New document › Guide: judul, tulis isi, tutup editor", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "Guide");
    await renameDocument(page, title);
    await typeInDocument(j, page, body, { append: true });
    await expectSaved(page);
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
    const info = await openInfo(page);
    await expect(info.getByText("Guide", { exact: true }).first()).toBeVisible();
    await expect(info.getByText("Operations", { exact: true }).first()).toBeVisible();
    await expect(info.getByText("Draft · Only you")).toBeVisible();
    await closeSheet(page, info);
  });

  await j.step(2, "Share › Publish ke divisi Operations; status \"Division Operations\" tetap setelah muat ulang, lalu keluar", async () => {
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await j.reload();
    await expectViewing(page, title);
    await expect(documentText(page)).toContainText(body);
    const info = await openInfo(page);
    await expect(info.getByText("Division Operations", { exact: true })).toBeVisible();
    await expect(info.getByText("Draft · Only you")).toHaveCount(0);
    await closeSheet(page, info);
    await closeEditor(j, page);
    await signOut();
  });

  await j.login("staff", { as: "Staff Operations" });

  await j.step(3, "Staff Operations mencari judulnya di Knowledge dan membacanya, lalu keluar", async () => {
    await searchKnowledge(title);
    await expect(knowledgeTable.getByRole("link", { name: title, exact: true })).toBeVisible();
    await knowledgeTable.getByRole("link", { name: title, exact: true }).click();
    await expectViewing(page, title);
    await expect(documentText(page)).toContainText(body);
    await closeEditor(j, page);
    await signOut();
  });

  await j.login("staff", { as: OTHER_DIVISION_STAFF_LABEL, email: OTHER_DIVISION_STAFF_EMAIL });

  await j.step(4, "Staff divisi lain: Knowledge › Source: Shared with me menampilkan dokumen yang dibagikan ke timnya, tetapi tidak judul baru itu", async () => {
    await searchKnowledge(SHARED_WITH_OTHER_TEAM);
    await showSharedWithMe();
    await expect(knowledgeTable.getByRole("link", { name: SHARED_WITH_OTHER_TEAM, exact: true })).toBeVisible();
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await j.settle(600);
    await expect(filterChip(page, "Source: Shared with me")).toBeVisible();
    await expect(main.getByText(/^No results for “/)).toBeVisible();
    await expect(main.getByRole("link", { name: title, exact: true })).toHaveCount(0);
  });

  await j.step(5, "Cari kalimat isi dokumen di Shared with me: tetap tidak ada", async () => {
    await main.getByRole("searchbox", { name: "Search" }).fill(`"${body}"`);
    await j.settle(600);
    await expect(filterChip(page, "Source: Shared with me")).toBeVisible();
    await expect(main.getByText(/^No results for “/)).toBeVisible();
    await expect(main.getByRole("link", { name: title, exact: true })).toHaveCount(0);
  });
});
