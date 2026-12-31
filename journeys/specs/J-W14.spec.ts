import type { Locator, Page } from "@playwright/test";
import { clickShellLink, expect, test } from "../lib/journey";
import {
  closePanel,
  documentText,
  expectEditable,
  expectSaved,
  newDocument,
  openDocument,
  openPanel,
  renameDocument,
  shareDocument,
  typeInDocument,
} from "../lib/knowledge";
import { openSecondUser, type SecondUser } from "../lib/second-user";

const LIVE_UPDATE_TIMEOUT_MS = 10_000;
const BESIDE_TEXT_PX = 24;

test("J-W14 Mendiskusikan kalimat dokumen lewat komentar di margin", async ({ j, page, browser, baseURL }) => {
  const title = `${j.uid("dok margin")} ${j.project}`;
  const opening = "JRN pembukaan prosedur shift";
  const sentence = "JRN serah terima dilakukan setiap pagi";
  const note = "JRN pukul berapa tepatnya?";
  const answer = "JRN pukul tujuh pagi";
  const main = page.getByRole("main");
  let author: SecondUser | undefined;

  try {
    await j.login("supervisor", { as: "Reviewer (Supervisor)" });
    author = await openSecondUser(browser, baseURL, "staff");
    const writer = author.page;

    await j.step(1, "Staff (jendela kedua): New document, judul, dua kalimat, langsung Publish", async () => {
      await clickShellLink(writer, /^Knowledge$/);
      await newDocument(writer);
      await renameDocument(writer, title);
      await typeInDocument(writer, opening, { click: false });
      await typeInDocument(writer, sentence, { append: true });
      await expectSaved(writer);
      await shareDocument(writer, { publish: true });
      await expect(writer.getByText("Published", { exact: true })).toBeVisible();
      await expectEditable(writer, title);
      await foldNavigation(writer);
    });

    await j.step(2, "Supervisor: buka dokumen, tutup panel navigasi, pilih kalimat kedua, Comment: isian tampil di margin", async () => {
      await j.nav("Knowledge");
      await main.getByRole("searchbox", { name: "Search" }).fill(title);
      await openDocument(page, title);
      await expectEditable(page, title);
      await foldNavigation(page);
      const line = paragraph(page, sentence);
      const before = await boxOf(line);
      await line.click({ clickCount: 3 });
      await page.getByRole("toolbar", { name: "Selected text" }).getByRole("button", { name: "Comment", exact: true }).click();
      const form = margin(page).getByRole("region", { name: "New comment" });
      await expect(form.getByRole("textbox", { name: "Comment", exact: true })).toBeFocused();
      await expectBeside(form, line);
      expect(await boxOf(line), "teks tidak bergeser saat isian komentar tampil").toEqual(before);
    });

    await j.step(3, `Tulis "${note}", Send: kartu komentar sejajar dengan kalimatnya`, async () => {
      const form = margin(page).getByRole("region", { name: "New comment" });
      await form.getByRole("textbox", { name: "Comment", exact: true }).fill(note);
      await form.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page.getByText("Comment added", { exact: true })).toBeVisible();
      await expect(form).toHaveCount(0);
      const card = commentCard(page);
      await expect(card).toContainText(note);
      await expectBeside(card, paragraph(page, sentence));
    });

    await j.step(4, "Staff melihat komentar di margin tanpa muat ulang dan membalasnya", async () => {
      const card = commentCard(writer);
      await expect(card).toContainText(note, { timeout: LIVE_UPDATE_TIMEOUT_MS });
      await expectBeside(card, paragraph(writer, sentence));
      await card.getByText(note, { exact: true }).click();
      await card.getByRole("button", { name: "Reply", exact: true }).click();
      await card.getByRole("textbox", { name: "Reply", exact: true }).fill(answer);
      await card.getByRole("button", { name: "Reply", exact: true }).click();
      await expect(card.getByRole("listitem").filter({ hasText: answer })).toBeVisible();
    });

    await j.step(5, "Supervisor melihat balasan tanpa muat ulang, lalu Resolve: kartu hilang di kedua layar", async () => {
      const card = commentCard(page);
      await expect(card.getByRole("listitem").filter({ hasText: answer })).toBeVisible({ timeout: LIVE_UPDATE_TIMEOUT_MS });
      await card.getByRole("button", { name: "Resolve", exact: true }).click();
      await expect(page.getByText("Comment resolved", { exact: true })).toBeVisible();
      await expect(margin(page)).toHaveCount(0);
      await expect(margin(writer)).toHaveCount(0, { timeout: LIVE_UPDATE_TIMEOUT_MS });
    });

    await j.step(6, "Muat ulang: margin kosong; Comments › Resolved memuat komentar dan balasannya", async () => {
      await j.reload();
      await expectEditable(page, title);
      await expect(documentText(page)).toContainText(sentence);
      const panel = await openPanel(page, "Comments");
      await expect(panel.getByText("No comments", { exact: true })).toBeVisible();
      await panel.getByRole("group", { name: "Show" }).getByRole("button", { name: /^Resolved/ }).click();
      const thread = panel.getByRole("article", { name: "Comment: Dev Supervisor" });
      await expect(thread).toContainText(note);
      await expect(thread).toContainText(answer);
      await expect(thread).toContainText(sentence);
      await closePanel(panel);
      await expect(margin(page)).toHaveCount(0);
    });
  } finally {
    await author?.close();
  }
});

function margin(page: Page): Locator {
  return page.locator('[data-slot="margin-comments"]');
}

function commentCard(page: Page): Locator {
  return margin(page).getByRole("article", { name: "Comment: Dev Supervisor" });
}

function paragraph(page: Page, text: string): Locator {
  return documentText(page).getByRole("paragraph").filter({ hasText: text });
}

async function foldNavigation(page: Page) {
  await page.getByRole("button", { name: "Close navigation", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open navigation", exact: true })).toBeVisible();
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("elemen tidak tampil");
  return box;
}

async function expectBeside(card: Locator, line: Locator) {
  await expect(async () => {
    const [cardBox, lineBox] = [await boxOf(card), await boxOf(line)];
    expect(cardBox.x, "kartu di sebelah kanan teks").toBeGreaterThanOrEqual(lineBox.x + lineBox.width);
    expect(Math.abs(cardBox.y - lineBox.y), "kartu sejajar dengan kalimatnya").toBeLessThanOrEqual(BESIDE_TEXT_PX);
  }).toPass({ timeout: 5_000 });
}
