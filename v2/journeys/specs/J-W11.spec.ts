import { expect, test } from "../lib/journey";
import {
  closeEditor,
  closeSheet,
  documentCanvas,
  expectSaved,
  expectViewing,
  moreAction,
  newDocument,
  openInfo,
  renameDocument,
  shareDocument,
  startEditing,
  typeInDocument,
} from "../lib/knowledge";

test("J-W11 Reviewer mengomentari dokumen, penulis melihat komentarnya", async ({ j, page }) => {
  const title = `${j.uid("dok komentar")} ${j.project}`;
  const body = "JRN prosedur serah terima";
  const note = "JRN mohon tambahkan jam serah terima";
  const main = page.getByRole("main");

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(1, "Knowledge › New document, isi, Share › Publish", async () => {
    await j.nav("Knowledge");
    await newDocument(j, page, "Blank document");
    await renameDocument(page, title);
    await typeInDocument(j, page, body);
    await expectSaved(page);
    await closeEditor(j, page);
    await main.getByRole("region", { name: "Recently opened" }).getByRole("link", { name: title }).click();
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await closeEditor(j, page);
    await j.account("Sign out");
  });

  await j.login("supervisor", { as: "Reviewer (Supervisor)" });

  await j.step(2, "Supervisor: Knowledge › cari dokumen › Viewing › Edit, pilih kalimat, tulis komentar", async () => {
    await j.nav("Knowledge");
    await main.getByRole("searchbox").first().fill(title);
    await main.getByRole("link", { name: title }).first().click();
    await expectViewing(page, title);
    await startEditing(page, title);
    const canvas = documentCanvas(page);
    await j.settle(1500);
    await canvas.click();
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("Shift+End");
    await page.keyboard.press("ControlOrMeta+Alt+KeyM");
    const sheet = page.getByRole("dialog", { name: "Comments" });
    await sheet.getByRole("textbox", { name: "Comment", exact: true }).fill(note);
    await sheet.getByRole("button", { name: "Comment", exact: true }).click();
    await expect(page.getByText("Comment added", { exact: true })).toBeVisible();
    await expect(sheet).toBeHidden();
    await expectSaved(page);
  });

  await j.step(3, "Editor › More › Comments: komentar tampil, klik kutipannya membawa ke teks", async () => {
    await moreAction(page, "Comments");
    const sheet = page.getByRole("dialog", { name: "Comments" });
    await expect(sheet.getByText(note)).toBeVisible();
    await sheet.getByRole("button", { name: `Go to text: ${body}` }).click();
    await expect(sheet).toBeHidden();
    await expectSaved(page);
    await closeEditor(j, page);
    await j.account("Sign out");
  });

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(4, "Penulis: Knowledge › filter Comments = Has open comments, badge 1 comment", async () => {
    await j.nav("Knowledge");
    const more = main.getByRole("search", { name: "Search knowledge" }).getByRole("button", { name: /^Filters\b/ });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await main.getByRole("combobox", { name: "Comments" }).click();
    await page.getByRole("option", { name: "Has open comments" }).click();
    const row = main.getByRole("row", { name: new RegExp(title) });
    await expect(row).toBeVisible();
    await expect(row.getByText("1 comment", { exact: true })).toBeVisible();
  });

  await j.step(5, "Buka dokumen: Info 1 comment, More › Comments berisi komentar reviewer", async () => {
    await main.getByRole("link", { name: title }).first().click();
    await expectViewing(page, title);
    const info = await openInfo(page);
    await expect(info.getByText("1 comment", { exact: true })).toBeVisible();
    await closeSheet(page, info);
    await moreAction(page, "Comments");
    const sheet = page.getByRole("dialog", { name: "Comments" });
    await expect(sheet.getByText(note)).toBeVisible();
    await expect(sheet.getByText("Dev Supervisor")).toBeVisible();
    await expect(sheet.getByText(body)).toBeVisible();
  });

  await j.step(6, "Muat ulang: badge tetap", async () => {
    await page.keyboard.press("Escape");
    await j.reload();
    await expectViewing(page, title);
    const info = await openInfo(page);
    await expect(info.getByText("1 comment", { exact: true })).toBeVisible();
  });
});
