import { expect, test } from "../lib/journey";
import {
  clickDocumentText,
  closeEditor,
  closeSheet,
  expectDocumentOpen,
  expectSaved,
  newDocument,
  openInfo,
  renameDocument,
  titleBox,
  typeInDocument,
} from "../lib/knowledge";

test("J-W10 Menautkan task dari dalam editor", async ({ j, page }) => {
  const task = `${j.uid("task tautan")} ${j.project}`;
  const title = `${j.uid("dok tautan")} ${j.project}`;
  const text = "JRN rujukan pekerjaan";
  const main = page.getByRole("main");

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(1, "Buat task JRN yang akan dirujuk", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(task);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(page.getByRole("dialog", { name: `Task “${task}” created` })).toBeVisible();
  });

  await j.step(2, "Knowledge › New document: judul, ketik kalimat, pilih kalimat itu", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "Blank document");
    await renameDocument(page, title);
    await typeInDocument(j, page, text);
    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+End");
    await expectSaved(page);
  });

  await j.step(3, "Ctrl+K: pemilih Link to work, Type = Task, pilih task JRN", async () => {
    await page.keyboard.press("ControlOrMeta+K");
    const dialog = page.getByRole("dialog", { name: "Link to work" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(text);
    await expect(dialog.getByRole("combobox", { name: "Type" })).toContainText("Task");
    await dialog.getByRole("combobox", { name: "Task" }).click();
    await page.getByRole("combobox", { name: "Task" }).last().fill(task);
    await page.getByRole("option", { name: task }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(`Linked to ${task}`)).toBeVisible();
  });

  await j.step(4, "Tombol tautan di bar atas: tooltip menjelaskan aturan hapus", async () => {
    const button = page.getByRole("banner").getByRole("button", { name: "Link to work" });
    await button.hover();
    await expect(page.getByText("Removing the link from the text keeps it in Used in.", { exact: false })).toBeVisible();
    await page.mouse.move(0, 400);
    await expectSaved(page);
  });

  await j.step(5, "Tutup editor, buka lagi: Info › Used in memuat task", async () => {
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await expect(titleBox(page)).toHaveValue(title, { timeout: 30_000 });
    const info = await openInfo(page);
    await expect(info.getByRole("group", { name: "Used in" }).getByRole("link", { name: task })).toBeVisible();
    await closeSheet(page, info);
  });

  await j.step(6, "Muat ulang, Ctrl/⌘+klik tautan di teks: task terbuka di aplikasi pada tab yang sama", async () => {
    await j.reload();
    await expectDocumentOpen(page);
    await j.settle(1000);
    const pages = page.context().pages().length;
    await clickDocumentText(j, page, text, { modifier: true });
    await expect(page).toHaveURL(/\/tasks\//, { timeout: 30_000 });
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    expect(page.context().pages()).toHaveLength(pages);
  });
});
