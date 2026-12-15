import { expect, test } from "../lib/journey";
import { closeEditor, expectSaved, newDocument, renameDocument, shareDocument, typeInDocument } from "../lib/knowledge";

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

  await j.login("supervisor", { as: "Penulis knowledge (Supervisor)" });

  await j.step(1, "Knowledge › New document › Guide: judul, tulis isi, tutup editor", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "Guide");
    await renameDocument(page, title);
    await typeInDocument(j, page, body, { append: true });
    await expectSaved(page);
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible({ timeout: 30_000 });
    await expect(main.getByText("Guide", { exact: true }).first()).toBeVisible();
    await expect(main.getByText("Operations", { exact: true }).first()).toBeVisible();
  });

  await j.step(2, "Share › Publish ke divisi Operations; status \"Division Operations\" tetap setelah muat ulang, lalu keluar", async () => {
    await expect(main.getByText("Draft · Only you").filter({ visible: true })).toBeVisible();
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText(body)).toBeVisible();
    await expect(main.getByText("Division Operations", { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(main.getByText("Draft · Only you")).toHaveCount(0);
    await signOut();
  });

  await j.login("staff", { as: "Staff Operations" });

  await j.step(3, "Staff Operations mencari judulnya di Knowledge dan membacanya, lalu keluar", async () => {
    await searchKnowledge(title);
    await expect(knowledgeTable.getByRole("link", { name: title, exact: true })).toBeVisible();
    await knowledgeTable.getByRole("link", { name: title, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText(body)).toBeVisible();
    await expect(page.locator('iframe[src*="/editor/"]')).toHaveCount(0);
    await signOut();
  });

  await j.login("staff", { as: OTHER_DIVISION_STAFF_LABEL, email: OTHER_DIVISION_STAFF_EMAIL });

  await j.step(4, "Staff divisi lain menemukan dokumen yang dibagikan ke timnya, tetapi tidak judul baru itu", async () => {
    await searchKnowledge(SHARED_WITH_OTHER_TEAM);
    await expect(knowledgeTable.getByRole("link", { name: SHARED_WITH_OTHER_TEAM, exact: true })).toBeVisible();
    await searchKnowledge(title);
    await expect(main.getByText(/^No results for “/)).toBeVisible();
    await expect(main.getByRole("link", { name: title, exact: true })).toHaveCount(0);
  });

  await j.step(5, "Cari kalimat isi dokumen: tetap tidak ada", async () => {
    await searchKnowledge(`"${body}"`);
    await expect(main.getByText(/^No results for “/)).toBeVisible();
    await expect(main.getByRole("link", { name: title, exact: true })).toHaveCount(0);
  });
});
