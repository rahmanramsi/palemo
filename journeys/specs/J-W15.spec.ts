import type { Page } from "@playwright/test";

import { clickShellLink, expect, isPhone, test } from "../lib/journey";
import {
  closePanel,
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

test("J-W15 Pembaca bertanya di dokumen yang tidak bisa ia ubah dan penulis menjawabnya", { tag: "@mobile" }, async ({ j, page, browser, baseURL }) => {
  const title = `${j.uid("dok tanya")} ${j.project}`;
  const opening = "JRN pembukaan prosedur gudang";
  const sentence = "JRN barang diperiksa sebelum disimpan";
  const added = "JRN tambahan setelah pertanyaan";
  const note = "JRN siapa yang memeriksa?";
  const answer = "JRN petugas gudang";
  const main = page.getByRole("main");
  let author: SecondUser | undefined;

  try {
    await j.login("staff", { as: "Pembaca (Staff)" });
    author = await openSecondUser(browser, baseURL, "supervisor");
    const writer = author.page;

    await j.step(1, "Supervisor (jendela kedua): New document, judul, dua kalimat, Publish", async () => {
      await clickShellLink(writer, /^Knowledge$/);
      await newDocument(writer);
      await renameDocument(writer, title);
      await typeInDocument(writer, opening, { click: false });
      await typeInDocument(writer, sentence, { append: true });
      await expectSaved(writer);
      await shareDocument(writer, { publish: true });
      await expect(writer.getByText("Published", { exact: true })).toBeVisible();
      await expectEditable(writer, title);
    });

    await j.step(2, "Staff: Knowledge › cari judul › buka, pilih kalimat kedua: hanya Comment yang tampil", async () => {
      await j.nav("Knowledge");
      await main.getByRole("searchbox", { name: "Search" }).fill(title);
      await openDocument(page, title);
      await expectReadOnly(page, title);
      await documentText(page).getByText(sentence, { exact: true }).click({ clickCount: 3 });
      await expect(selectionTools(page).getByRole("button")).toHaveText(["Comment"]);
    });

    await j.step(3, `Comment, tulis "${note}", Send: isi dokumen tetap`, async () => {
      const before = await storedText(page);
      await selectionTools(page).getByRole("button", { name: "Comment", exact: true }).click();
      const form = page.getByRole("region", { name: "New comment" });
      await form.getByRole("textbox", { name: "Comment", exact: true }).fill(note);
      await form.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page.getByText("Comment added", { exact: true })).toBeVisible();
      await expect(form).toHaveCount(0);
      expect(await storedText(page)).toBe(before);
      if (isPhone(page)) {
        const sheet = page.getByRole("dialog", { name: "Comments", exact: true });
        await expect(sheet.getByRole("article", { name: "Comment: Dev Staff" })).toContainText(note);
        await closePanel(sheet);
      }
      await expectReadOnly(page, title);
    });

    await j.step(4, "Supervisor melihat komentar tanpa muat ulang, terus mengetik tanpa konflik, lalu membalas", async () => {
      const panel = await openPanel(writer, "Comments");
      const thread = panel.getByRole("article", { name: "Comment: Dev Staff" });
      await expect(thread).toContainText(note, { timeout: LIVE_UPDATE_TIMEOUT_MS });
      await expect(thread).toContainText(sentence);
      await typeInDocument(writer, added, { append: true });
      await expectSaved(writer);
      await expect(writer.getByRole("dialog")).toHaveCount(0);
      await thread.getByRole("button", { name: "Reply", exact: true }).click();
      await thread.getByRole("textbox", { name: "Reply", exact: true }).fill(answer);
      await thread.getByRole("button", { name: "Reply", exact: true }).click();
      await expect(thread.getByRole("listitem").filter({ hasText: answer })).toBeVisible();
    });

    await j.step(5, "Staff, setelah muat ulang: Comments memuat jawabannya; Resolve komentar miliknya", async () => {
      await expect(documentText(page)).toContainText(added, { timeout: LIVE_UPDATE_TIMEOUT_MS });
      await j.reload();
      await expectReadOnly(page, title);
      const panel = await openPanel(page, "Comments");
      const thread = panel.getByRole("article", { name: "Comment: Dev Staff" });
      await expect(thread).toContainText(answer);
      await expect(thread.getByRole("button", { name: `Go to text: ${sentence}` })).toBeVisible();
      await expect(thread.getByRole("button", { name: "Actions for comment: Dev Supervisor" })).toHaveCount(0);
      await thread.getByRole("button", { name: "Resolve", exact: true }).click();
      await expect(page.getByText("Comment resolved", { exact: true })).toBeVisible();
      await expect(panel.getByText("No comments", { exact: true })).toBeVisible();
      await closePanel(panel);
    });
  } finally {
    await author?.close();
  }
});

function selectionTools(page: Page) {
  return page.getByRole("toolbar", { name: "Selected text" });
}
