import { expect, test } from "../lib/journey";
import {
  chooseKnowledgeFilter,
  closeDocument,
  closePanel,
  documentText,
  expectEditable,
  expectSaved,
  knowledgeRow,
  newDocument,
  openDocument,
  openPanel,
  renameDocument,
  shareDocument,
  typeInDocument,
} from "../lib/knowledge";

test("J-W11 Reviewer mengomentari dokumen, penulis melihat komentarnya", async ({ j, page }) => {
  const title = `${j.uid("dok komentar")} ${j.project}`;
  const body = "JRN prosedur serah terima";
  const note = "JRN mohon tambahkan jam serah terima";
  const main = page.getByRole("main");

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(1, "Knowledge › New document, isi, Publish", async () => {
    await j.nav("Knowledge");
    await newDocument(page);
    await renameDocument(page, title);
    await typeInDocument(page, body);
    await expectSaved(page);
    await closeDocument(j, page);
    await openDocument(page, title);
    await shareDocument(page, { publish: true });
    await expect(page.getByText("Published", { exact: true })).toBeVisible();
    await closeDocument(j, page);
    await j.account("Sign out");
  });

  await j.login("supervisor", { as: "Reviewer (Supervisor)" });

  await j.step(2, "Supervisor: Knowledge › cari dokumen › buka, pilih kalimat, Comment, tulis komentar", async () => {
    await j.nav("Knowledge");
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await openDocument(page, title);
    await expectEditable(page, title);
    await documentText(page).getByText(body, { exact: true }).click({ clickCount: 3 });
    await page.getByRole("toolbar", { name: "Selected text" }).getByRole("button", { name: "Comment", exact: true }).click();
    const form = page.getByRole("region", { name: "New comment" });
    await form.getByRole("textbox", { name: "Comment", exact: true }).fill(note);
    await form.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Comment added", { exact: true })).toBeVisible();
    await expect(form).toHaveCount(0);
  });

  await j.step(3, "More actions › Comments: komentar tampil, klik kutipannya membawa ke teks", async () => {
    const panel = await openPanel(page, "Comments");
    await expect(panel.getByText(note)).toBeVisible();
    await panel.getByRole("button", { name: `Go to text: ${body}` }).click();
    await expect(documentText(page).getByText(body, { exact: true })).toBeInViewport();
    await closePanel(panel);
    await closeDocument(j, page);
    await j.account("Sign out");
  });

  await j.login("staff", { as: "Penulis knowledge (Staff)" });

  await j.step(4, "Penulis: Knowledge › filter Comments = Has open comments, badge 1 comment", async () => {
    await j.nav("Knowledge");
    await chooseKnowledgeFilter(page, "Comments", "Has open comments");
    const row = knowledgeRow(page, title);
    await expect(row).toBeVisible();
    await expect(row.getByText("1 comment", { exact: true })).toBeVisible();
  });

  await j.step(5, "Buka dokumen: Info › Open comments 1, More actions › Comments berisi komentar reviewer", async () => {
    await openDocument(page, title);
    await expectEditable(page, title);
    const info = await openPanel(page, "Info");
    await expect(info.getByRole("button", { name: "1", exact: true })).toBeVisible();
    await closePanel(info);
    const panel = await openPanel(page, "Comments");
    await expect(panel.getByText(note)).toBeVisible();
    await expect(panel.getByText("Dev Supervisor")).toBeVisible();
    await expect(panel.getByText(body)).toBeVisible();
  });

  await j.step(6, "Muat ulang: badge tetap", async () => {
    await j.reload();
    await expectEditable(page, title);
    const info = await openPanel(page, "Info");
    await expect(info.getByRole("button", { name: "1", exact: true })).toBeVisible();
  });
});
