import { expect, test } from "../lib/journey";
import { chooseFiles, fakePdfFile, pdfFile, pngFile } from "../lib/files";
import { boardCard, openTasks, searchTasks } from "../lib/tasks";

test("J-S14 Melampirkan berkas ke task, melihat pratinjau, lalu menghapus lampiran yang salah", { tag: "@mobile" }, async ({ j, page }) => {
  const title = `${j.uid("lampiran S14")} ${j.project}`;
  const main = page.getByRole("main");
  const createDialog = page.getByRole("dialog", { name: "Create task" });
  const sheet = page.getByRole("dialog", { name: title, exact: true });
  const section = sheet.locator("section").filter({ has: page.getByRole("heading", { name: "Attachments", exact: true }) });
  const files = section.locator('ul[data-slot="task-attachment-list"]').getByRole("listitem");
  const marker = boardCard(page, title).locator("[data-board-attachments]");

  await j.login("staff");

  await j.step(1, "Tasks › Create task untuk diri sendiri, lalu cari kartunya", async () => {
    await openTasks(j);
    await main.getByRole("button", { name: "Create task" }).click();
    await createDialog.getByRole("textbox", { name: "Title" }).fill(title);
    await createDialog.getByRole("button", { name: "Create task" }).click();
    await expect(createDialog).toBeHidden();
    await searchTasks(page, title);
    await expect(boardCard(page, title)).toBeVisible();
  });

  await j.step(2, "Buka kartu › Attachments › Upload foto dan PDF", async () => {
    await boardCard(page, title).getByRole("link", { name: title, exact: true }).click();
    await expect(sheet).toBeVisible();
    await section.scrollIntoViewIfNeeded();
    await chooseFiles(page, section.getByRole("button", { name: "Upload" }), [pngFile("Foto lokasi.png"), pdfFile("Notulen salah.pdf")]);
    await expect(files).toHaveCount(2, { timeout: 15_000 });
    await expect(section.getByRole("link", { name: "Download Foto lokasi.png" })).toBeVisible();
    await expect(section.getByRole("link", { name: "Download Notulen salah.pdf" })).toBeVisible();
  });

  await j.step(3, "Upload PDF palsu: ditolak di baris unggahan tanpa tombol coba lagi", async () => {
    await chooseFiles(page, section.getByRole("button", { name: "Upload" }), [fakePdfFile("palsu.pdf")]);
    const rejected = section.locator('ul[data-slot="upload-queue"]').getByRole("listitem").filter({ hasText: "palsu.pdf" });
    await expect(rejected).toContainText("This file type isn’t allowed");
    await expect(rejected.getByRole("button", { name: "Retry palsu.pdf" })).toHaveCount(0);
    await rejected.getByRole("button", { name: "Dismiss palsu.pdf" }).click();
    await expect(rejected).toHaveCount(0);
    await expect(files).toHaveCount(2);
  });

  await j.step(4, "Preview Foto lokasi.png, lalu tutup", async () => {
    await section.getByRole("button", { name: "Preview Foto lokasi.png" }).click();
    const preview = page.getByRole("dialog", { name: "Foto lokasi.png" });
    await expect(preview.getByRole("img")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(preview).toBeHidden();
    await expect(sheet).toBeVisible();
  });

  await j.step(5, "Tutup sheet: kartu menunjukkan 2 lampiran", async () => {
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(marker).toHaveAccessibleName("2 attachments");
  });

  await j.step(6, "Buka kartu lagi › Delete Notulen salah.pdf › konfirmasi", async () => {
    await boardCard(page, title).getByRole("link", { name: title, exact: true }).click();
    await section.scrollIntoViewIfNeeded();
    await section.getByRole("button", { name: "Delete Notulen salah.pdf" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Delete Notulen salah.pdf?" }).or(page.getByRole("dialog", { name: "Delete Notulen salah.pdf?" }));
    await confirm.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(files).toHaveCount(1);
    await expect(section.getByRole("link", { name: "Download Foto lokasi.png" })).toBeVisible();
  });

  await j.step(7, "Muat ulang: kartu menunjukkan 1 lampiran, foto tetap ada", async () => {
    await page.keyboard.press("Escape");
    await j.reload();
    await expect(marker).toHaveAccessibleName("1 attachment");
    await boardCard(page, title).getByRole("link", { name: title, exact: true }).click();
    await expect(files).toHaveCount(1);
    await expect(section.getByRole("button", { name: "Preview Foto lokasi.png" })).toBeVisible();
  });
});
