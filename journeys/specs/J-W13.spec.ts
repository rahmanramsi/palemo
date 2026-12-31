import { clickShellLink, expect, test } from "../lib/journey";
import {
  closeDocument,
  closePanel,
  documentMore,
  documentText,
  expectEditable,
  expectReadOnly,
  expectSaved,
  newDocument,
  openDocument,
  openPanel,
  renameDocument,
  shareDocument,
  storedText,
  typeInDocument,
} from "../lib/knowledge";
import { openSecondUser, type SecondUser } from "../lib/second-user";

const LIVE_UPDATE_TIMEOUT_MS = 10_000;

test("J-W13 Pembaca membuka dokumen dari beranda, tidak bisa mengubahnya, dan melihat perubahan tanpa muat ulang", { tag: "@mobile" }, async ({ j, page, browser, baseURL }) => {
  const title = `${j.uid("dok pembaca")} ${j.project}`;
  const body = "JRN panduan untuk dibaca tim";
  const attempt = "JRN ubahan pembaca";
  const update = "JRN tambahan penulis";
  const main = page.getByRole("main");
  const writes: string[] = [];
  let second: SecondUser | undefined;

  async function signOut() {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  }

  try {
    await j.login("supervisor", { as: "Penulis knowledge (Supervisor)" });

    await j.step(1, "Supervisor: Knowledge › New document › Guide, isi, Publish ke divisi, lalu keluar", async () => {
      await j.nav("Knowledge");
      await newDocument(page, "Guide");
      await renameDocument(page, title);
      await typeInDocument(page, body, { append: true });
      await expectSaved(page);
      await shareDocument(page, { publish: true });
      await expect(page.getByText("Published", { exact: true })).toBeVisible();
      await expectSaved(page);
      await closeDocument(j, page);
      await signOut();
    });

    await j.login("staff", { as: "Pembaca (Staff)" });

    page.on("request", (request) => {
      if (["PUT", "POST", "PATCH", "DELETE"].includes(request.method()) && request.url().includes("/api/v1/knowledge")) {
        writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
      }
    });

    await j.step(2, "Staff: beranda › Knowledge › cari judul › buka: halaman baca tanpa kontrol ubah", async () => {
      await j.nav("Knowledge");
      await main.getByRole("searchbox", { name: "Search" }).fill(title);
      await j.settle(600);
      await openDocument(page, title);
      await expectReadOnly(page, title);
      await expect(documentText(page)).toContainText(body);
    });

    await j.step(3, "More actions: hanya aksi baca; Info menampilkan penulis", async () => {
      await documentMore(page).click();
      await expect(page.getByRole("menuitem")).toHaveText([
        ...(j.isMobile ? ["Contents"] : []),
        "Pin",
        "Info",
        "Comments",
        "Version history",
        "Activity",
        "Download DOCX",
      ]);
      await page.keyboard.press("Escape");
      const info = await openPanel(page, "Info");
      await expect(info.getByText("Dev Supervisor").first()).toBeVisible();
      await expect(info.getByRole("button", { name: "Edit details" })).toHaveCount(0);
      await closePanel(info);
    });

    await j.step(4, `Klik isi dokumen, ketik "${attempt}", hapus baris, Ctrl+S: isi dokumen tetap`, async () => {
      const before = await storedText(page);
      expect(before).toContain(body);
      await documentText(page).getByText(body).click();
      await page.keyboard.type(attempt, { delay: 40 });
      await page.keyboard.press("Enter");
      await page.keyboard.press("Backspace");
      await page.keyboard.press("ControlOrMeta+S");
      await j.settle(2500);
      expect(await storedText(page)).toBe(before);
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    await j.step(5, `Penulis (jendela kedua) menambah "${update}"; pembaca melihatnya tanpa muat ulang`, async () => {
      second = await openSecondUser(browser, baseURL, "supervisor");
      const author = second.page;
      await clickShellLink(author, /^Knowledge$/);
      await author.getByRole("main").getByRole("searchbox", { name: "Search" }).fill(title);
      await openDocument(author, title);
      await expectEditable(author, title);
      await expect(documentText(page)).not.toContainText(update);
      await typeInDocument(author, update, { append: true });
      await expectSaved(author);
      await expect(documentText(page)).toContainText(update, { timeout: LIVE_UPDATE_TIMEOUT_MS });
      await expectReadOnly(page, title);
    });

    await j.step(6, "Muat ulang: isi tetap dan tidak ada permintaan ubah ke server; kembali", async () => {
      await j.reload();
      await expectReadOnly(page, title);
      await expect(documentText(page)).toContainText(body);
      await expect(documentText(page)).toContainText(update);
      await expect(documentText(page)).not.toContainText(attempt);
      expect(await storedText(page)).not.toContain(attempt);
      await closeDocument(j, page);
      expect(writes).toEqual([]);
    });
  } finally {
    await second?.close();
  }
});
