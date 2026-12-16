import { expect, test } from "../lib/journey";
import {
  closeEditor,
  closeSheet,
  documentText,
  editorText,
  expectSaved,
  expectViewing,
  newDocument,
  openInfo,
  renameDocument,
  shareDocument,
  typeInDocument,
} from "../lib/knowledge";

test("J-W13 Pembaca membuka dokumen dari beranda dalam Viewing dan tidak bisa mengubahnya", { tag: "@mobile" }, async ({ j, page }) => {
  const title = `${j.uid("dok pembaca")} ${j.project}`;
  const body = "JRN panduan untuk dibaca tim";
  const attempt = "JRN ubahan pembaca";
  const main = page.getByRole("main");
  const writes: string[] = [];

  async function signOut() {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  }

  await j.login("supervisor", { as: "Penulis knowledge (Supervisor)" });

  await j.step(1, "Supervisor: Knowledge › New document › Guide, isi, Share › Publish ke divisi, lalu keluar", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "Guide");
    await renameDocument(page, title);
    await typeInDocument(j, page, body, { append: true });
    await expectSaved(page);
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await expectSaved(page);
    await closeEditor(j, page);
    await signOut();
  });

  await j.login("staff", { as: "Pembaca (Staff)" });

  page.on("request", (request) => {
    if (["PUT", "POST", "PATCH", "DELETE"].includes(request.method()) && request.url().includes("/api/v1/knowledge")) {
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }
  });

  await j.step(2, "Staff: beranda › Knowledge › cari judul › buka: Viewing tanpa kontrol ubah", async () => {
    await j.nav("Knowledge");
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await j.settle(600);
    const results = main.getByRole("table", { name: "Knowledge" }).or(main.getByRole("list", { name: "Knowledge" })).first();
    await results.getByRole("link", { name: title, exact: true }).click();
    await expectViewing(page, title);
    await expect(documentText(page)).toContainText(body);
    const bar = page.getByRole("banner");
    await expect(bar.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Share", exact: true })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: "Link to work" })).toHaveCount(0);
  });

  await j.step(3, "More actions: hanya aksi baca; Info menampilkan penulis", async () => {
    await page.getByRole("button", { name: "More actions" }).first().click();
    await expect(page.getByRole("menuitem")).toHaveText([
      "Info",
      "Comments",
      "Version history",
      "Activity",
      "Download DOCX",
      "Export PDF",
    ]);
    await page.keyboard.press("Escape");
    const info = await openInfo(page);
    await expect(info.getByText("Dev Supervisor").first()).toBeVisible();
    await expect(info.getByRole("button", { name: "Edit details" })).toHaveCount(0);
    await closeSheet(page, info);
  });

  await j.step(4, `Klik kanvas, ketik "${attempt}", hapus baris, Ctrl+S: isi dokumen tetap`, async () => {
    const before = await editorText(j);
    expect(before).toContain(body);
    await j.editor().locator("canvas").first().click();
    await page.keyboard.type(attempt, { delay: 40 });
    await page.keyboard.press("Enter");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("ControlOrMeta+S");
    await j.settle(2500);
    expect(await editorText(j)).toBe(before);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  await j.step(5, "Muat ulang: isi tetap dan tidak ada permintaan ubah ke server; kembali", async () => {
    await j.reload();
    await expectViewing(page, title);
    await expect(documentText(page)).toContainText(body);
    await expect(documentText(page)).not.toContainText(attempt);
    expect(await editorText(j)).not.toContain(attempt);
    await closeEditor(j, page);
    expect(writes).toEqual([]);
  });
});
