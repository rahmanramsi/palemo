import { expect, test } from "../lib/journey";
import {
  closeEditor,
  closeSheet,
  documentMode,
  documentText,
  editorText,
  expectDocumentOpen,
  expectSaved,
  expectViewing,
  newDocument,
  openInfo,
  renameDocument,
  shareDocument,
  titleBox,
  typeInDocument,
} from "../lib/knowledge";

test("J-W9 Staff membuat dokumen baru, menyimpannya sebagai draf, lalu membagikannya ke divisi", { tag: "@mobile" }, async ({ j, page }) => {
  const title = `${j.uid("draf")} ${j.project}`;
  const body = "JRN catatan serah terima shift";
  const main = page.getByRole("main");
  const results = main.getByRole("table", { name: "Knowledge" }).or(main.getByRole("list", { name: "Knowledge" })).first();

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
    const openFilters = main.getByRole("button", { name: /^Filters?\b/ });
    if (j.isMobile && (await openFilters.isVisible())) await openFilters.click();
    await page.getByRole("combobox", { name: "Show" }).filter({ visible: true }).click();
    await page.getByRole("option", { name: "My drafts", exact: true }).click();
    if (j.isMobile && (await page.getByRole("dialog", { name: /Filter/ }).isVisible())) await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/[?&]status=draft\b/);
    await j.settle();
  }

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(1, "Knowledge › New document › Blank document: editor layar penuh, langsung mengetik", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "Blank document");
    await expect(page.getByRole("navigation", { name: /^(Main|Utama)$/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Share", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "More actions" })).toBeVisible();
    await typeInDocument(j, page, body, { click: false });
    await expectSaved(page);
    await renameDocument(page, title);
  });

  await j.step(2, "Tutup editor: dokumen tersimpan dan tampil di Recently opened serta filter Show: My drafts", async () => {
    await closeEditor(j, page);
    await expect(page.getByRole("heading", { level: 1, name: "Knowledge" })).toBeVisible();
    await expect(main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title })).toBeVisible();
    await showMyDrafts();
    await expect(results.getByRole("link", { name: title, exact: true })).toBeVisible();
    await expect(results.getByText("Draft", { exact: true }).first()).toBeVisible();
  });

  await j.step(3, "Buka draf: isi tersimpan, status \"Draft · Only you\"; keluar", async () => {
    await results.getByRole("link", { name: title, exact: true }).click();
    await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
    await expect(documentMode(page)).toHaveAttribute("data-mode", "editing");
    await expectDocumentOpen(page);
    expect(await editorText(j)).toContain(body);
    const info = await openInfo(page);
    await expect(info.getByText("Draft · Only you")).toBeVisible();
    await closeSheet(page, info);
    await closeEditor(j, page);
    await signOut();
  });

  await j.login("supervisor");

  await j.step(4, "Supervisor mencari judul draf: tidak ada; keluar", async () => {
    await searchKnowledge(title);
    await expect(main.getByText(/^No results for “/)).toBeVisible();
    await expect(main.getByRole("link", { name: title, exact: true })).toHaveCount(0);
    await signOut();
  });

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(5, "Staff: Show: My drafts › buka draf › Share › Publish ke divisi", async () => {
    await j.nav("Knowledge");
    await showMyDrafts();
    await results.getByRole("link", { name: title, exact: true }).click();
    await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    const info = await openInfo(page);
    await expect(info.getByText("Division Operations", { exact: true })).toBeVisible();
    await expect(info.getByText("Draft · Only you")).toHaveCount(0);
    await closeSheet(page, info);
    await closeEditor(j, page);
  });

  await j.step(6, "Filter My drafts tidak lagi memuatnya; keluar", async () => {
    await j.nav("Knowledge");
    await showMyDrafts();
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await j.settle(600);
    await expect(results.getByRole("link", { name: title, exact: true })).toHaveCount(0);
    await expect(main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title })).toBeVisible();
    await signOut();
  });

  await j.login("supervisor");

  await j.step(7, "Supervisor menemukan dokumen dan membacanya di Viewing", async () => {
    await searchKnowledge(title);
    await results.getByRole("link", { name: title, exact: true }).click();
    await expectViewing(page, title);
    await expect(documentText(page)).toContainText(body);
    const info = await openInfo(page);
    await expect(info.getByText(/\bby Dev Staff$/)).toBeVisible();
    await closeSheet(page, info);
  });
});
