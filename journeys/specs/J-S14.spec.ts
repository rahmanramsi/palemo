import { expect, test } from "../lib/journey";
import { cameraPhotoFile, chooseFiles, fakePdfFile, pdfFile, pngFile } from "../lib/files";
import { backToBoard, boardCard, openTasks, searchTasks, taskDetail } from "../lib/tasks";

test("J-S14 Melampirkan berkas ke task, melihat pratinjau, lalu menghapus lampiran yang salah", { tag: "@mobile" }, async ({ j, page }) => {
  const title = `${j.uid("lampiran S14")} ${j.project}`;
  const main = page.getByRole("main");
  const createDialog = page.getByRole("dialog", { name: "Create task" });
  const detail = taskDetail(page, title);
  const section = detail.locator('[data-slot="task-attachments"]');
  const files = section.locator('ul[data-slot="task-attachment-list"]').getByRole("listitem");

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

  await j.step(2, "Buka kartu › Add attachment: foto dan PDF", async () => {
    await boardCard(page, title).getByRole("link", { name: title, exact: true }).click();
    await expect(detail).toBeVisible();
    await section.scrollIntoViewIfNeeded();
    await chooseFiles(page, section.getByRole("button", { name: "Add attachment" }), [pngFile("Foto lokasi.png"), pdfFile("Notulen salah.pdf")]);
    await expect(files).toHaveCount(2, { timeout: 15_000 });
    await expect(section.getByRole("link", { name: "Download Foto lokasi.png" })).toBeVisible();
    await expect(section.getByRole("link", { name: "Download Notulen salah.pdf" })).toBeVisible();
  });

  await j.step(3, "Upload PDF palsu: ditolak di baris unggahan tanpa tombol coba lagi", async () => {
    await chooseFiles(page, section.getByRole("button", { name: "Add attachment" }), [fakePdfFile("palsu.pdf")]);
    const rejected = section.locator('ul[data-slot="upload-queue"]').getByRole("listitem").filter({ hasText: "palsu.pdf" });
    await expect(rejected).toContainText("File type not allowed · Only JPEG, PNG, WebP, PDF, Word, Excel, PowerPoint or CSV");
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
    await expect(detail).toBeVisible();
  });

  await j.step(5, "Kembali ke papan, lalu buka kartu lagi: dua lampiran tetap ada", async () => {
    await backToBoard(page, title);
    await boardCard(page, title).getByRole("link", { name: title, exact: true }).click();
    await expect(detail).toBeVisible();
    await expect(files).toHaveCount(2);
  });

  await j.step(6, "Delete Notulen salah.pdf › konfirmasi", async () => {
    await section.scrollIntoViewIfNeeded();
    await section.getByRole("button", { name: "Delete Notulen salah.pdf" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Delete Notulen salah.pdf?" }).or(page.getByRole("dialog", { name: "Delete Notulen salah.pdf?" }));
    await confirm.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect(files).toHaveCount(1);
    await expect(section.getByRole("link", { name: "Download Foto lokasi.png" })).toBeVisible();
  });

  await j.step(7, "Kembali ke papan, muat ulang, buka kartu lagi: satu lampiran, foto tetap bisa dipratinjau", async () => {
    await backToBoard(page, title);
    await j.reload();
    await boardCard(page, title).getByRole("link", { name: title, exact: true }).click();
    await expect(detail).toBeVisible();
    await expect(files).toHaveCount(1);
    await expect(section.getByRole("button", { name: "Preview Foto lokasi.png" })).toBeVisible();
  });

  await j.step(8, "Add attachment: foto kamera 4032×3024 sekitar 5 MB, pratinjau, lalu muat ulang", async () => {
    const photo = cameraPhotoFile("Foto kamera lokasi.jpg");
    expect(photo.buffer.length).toBeGreaterThan(4_500_000);
    await section.scrollIntoViewIfNeeded();
    await chooseFiles(page, section.getByRole("button", { name: "Add attachment" }), [photo]);
    await expect(files).toHaveCount(2, { timeout: 60_000 });
    await expect(section.locator('ul[data-slot="upload-queue"]').getByRole("listitem").filter({ hasText: photo.name })).toHaveCount(0, { timeout: 60_000 });
    await section.getByRole("button", { name: `Preview ${photo.name}` }).click();
    const preview = page.getByRole("dialog", { name: photo.name });
    await expect(preview.getByRole("img")).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press("Escape");
    await expect(preview).toBeHidden();
    await j.reload();
    await expect(detail).toBeVisible();
    await expect(files).toHaveCount(2);
    await expect(section.getByRole("link", { name: `Download ${photo.name}` })).toBeVisible();
  });
});
