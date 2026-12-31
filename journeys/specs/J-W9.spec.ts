import { expect, test } from "../lib/journey";
import {
  chooseKnowledgeFilter,
  closeDocument,
  closePanel,
  documentBar,
  documentText,
  downloadDocx,
  expectSaved,
  knowledgeRow,
  newDocument,
  openDocument,
  openPanel,
  openedForEditing,
  renameDocument,
  shareDocument,
  storedText,
  typeInDocument,
} from "../lib/knowledge";

test("J-W9 Staff membuat dokumen baru, menyimpannya sebagai draf, lalu membagikannya ke divisi", { tag: "@mobile" }, async ({ j, page }) => {
  const title = `${j.uid("draf W9")} ${j.project}`;
  const body = "JRN catatan serah terima shift";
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

  async function showMyDrafts() {
    await chooseKnowledgeFilter(page, "Show", "My drafts");
    await expect(page).toHaveURL(/[?&]status=draft\b/);
    await j.settle();
  }

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(1, "Knowledge › New document › ketik judul, Enter, ketik isi: tersimpan sebagai draf di dalam aplikasi", async () => {
    await j.nav("Knowledge");
    await newDocument(page);
    if (!j.isMobile) {
      await expect(page.getByRole("complementary", { name: "Sidebar" })).toBeVisible();
      await expect(documentBar(page).getByRole("button", { name: "Publish", exact: true })).toBeVisible();
    }
    await expect(documentBar(page).getByText("Draft", { exact: true })).toBeVisible();
    await renameDocument(page, title);
    await typeInDocument(page, body, { click: false });
    await expectSaved(page);
  });

  await j.step(2, "Tutup dokumen: tampil di daftar dan di filter Show: My drafts", async () => {
    await closeDocument(j, page);
    await expect(page.getByRole("heading", { level: 1, name: "Knowledge" })).toBeVisible();
    await expect(knowledgeRow(page, title)).toBeVisible();
    await showMyDrafts();
    await expect(knowledgeRow(page, title)).toBeVisible();
    await expect(knowledgeRow(page, title)).toContainText(j.isMobile ? "Draft" : "Only me");
  });

  await j.step(3, "Buka draf: isi tersimpan, badge Draft, unduhan Word, Visible to \"Only you\"; keluar", async () => {
    await openDocument(page, title);
    await openedForEditing(page, title);
    expect(await storedText(page)).toContain(body);
    await expect(documentBar(page).getByText("Draft", { exact: true })).toBeVisible();
    expect(await downloadDocx(page)).toContain(body);
    const info = await openPanel(page, "Info");
    await expect(info.getByText("Only you", { exact: true })).toBeVisible();
    await closePanel(info);
    await closeDocument(j, page);
    await signOut();
  });

  await j.login("supervisor");

  await j.step(4, "Supervisor mencari judul draf: tidak ada; keluar", async () => {
    await searchKnowledge(title);
    await expect(main.getByText(/^No results for “/)).toBeVisible();
    await expect(knowledgeRow(page, title)).toHaveCount(0);
    await signOut();
  });

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(5, "Staff: Show: My drafts › buka draf › Publish ke divisi; badge Draft hilang", async () => {
    await j.nav("Knowledge");
    await showMyDrafts();
    await openDocument(page, title);
    await openedForEditing(page, title);
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await expect(documentBar(page).getByText("Draft", { exact: true })).toHaveCount(0);
    const info = await openPanel(page, "Info");
    await expect(info.getByText("Division Operations", { exact: true })).toBeVisible();
    await expect(info.getByText("Only you", { exact: true })).toHaveCount(0);
    await closePanel(info);
    await closeDocument(j, page);
  });

  await j.step(6, "Filter My drafts tidak lagi memuatnya; keluar", async () => {
    await j.nav("Knowledge");
    await showMyDrafts();
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await j.settle(600);
    await expect(knowledgeRow(page, title)).toHaveCount(0);
    await signOut();
  });

  await j.login("supervisor");

  await j.step(7, "Supervisor menemukan dokumen dan membacanya", async () => {
    await searchKnowledge(title);
    await openDocument(page, title);
    await expect(documentText(page)).toContainText(body);
    const info = await openPanel(page, "Info");
    await expect(info.getByRole("definition").filter({ hasText: "Dev Staff" }).first()).toBeVisible();
    await closePanel(info);
  });
});
