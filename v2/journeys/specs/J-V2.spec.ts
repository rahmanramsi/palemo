import type { Page } from "@playwright/test";
import { expect, test } from "../lib/journey";

const UNIT_SECONDS: Record<string, number> = {
  minute: 60,
  hour: 3_600,
  day: 86_400,
  week: 604_800,
  month: 2_629_800,
  year: 31_557_600,
};

type QueueRow = { title: string; waitingSeconds: number; jrn: boolean };

const queueRows = (page: Page) =>
  page.getByRole("table", { name: "Waiting reviews" }).getByRole("rowgroup").nth(1).getByRole("row")
    .or(page.getByRole("list", { name: "Waiting reviews" }).getByRole("listitem"));

const badge = async (page: Page) => {
  const name = await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Review queue\s*, \d+ waiting$/ }).first().ariaSnapshot();
  return Number(/, (\d+) waiting\b/.exec(name)?.[1] ?? NaN);
};

const readQueue = async (page: Page): Promise<QueueRow[]> => {
  const rows = queueRows(page);
  await expect(rows.first()).toBeVisible();
  const out: QueueRow[] = [];
  for (const row of await rows.all()) {
    const title = ((await row.getByRole("link").first().textContent()) ?? "").trim();
    const text = await row.innerText();
    const m = /(\d+)\s+(minute|hour|day|week|month|year)s?\b/.exec(text);
    out.push({ title, waitingSeconds: m ? Number(m[1]) * UNIT_SECONDS[m[2]!]! : NaN, jrn: title.startsWith("JRN") });
  }
  return out;
};

const titlesWith = (rows: QueueRow[], title: string) => rows.filter((r) => r.title === title).length;

test("J-V2 Memutuskan review yang paling lama menunggu: setujui dan minta revisi", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("supervisor", { as: "Reviewer (Supervisor)" });
  const note = j.uid("revisi");
  const main = page.getByRole("main");
  const decidedRows = () =>
    page.getByRole("table", { name: "Decided reviews" }).getByRole("row")
      .or(page.getByRole("list", { name: "Decided reviews" }).getByRole("listitem"));
  let before: QueueRow[] = [];
  let badgeBefore = 0;
  let approved = "";
  let nextTop = "";
  let revised = "";

  const openQueue = async () => {
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    const perPage = page.getByRole("navigation", { name: "Review pages" }).getByRole("combobox", { name: "Rows per page" });
    if ((await perPage.isVisible()) && !/50/.test(await perPage.innerText())) {
      await perPage.click();
      await page.getByRole("option", { name: "50", exact: true }).click();
      await j.settle();
    }
  };

  await j.step(1, "Review queue, 50 baris per halaman: badge sama dengan jumlah baris, urutan dari yang paling lama menunggu", async () => {
    await openQueue();
    await expect(async () => {
      before = await readQueue(page);
      badgeBefore = await badge(page);
      expect(badgeBefore, "badge sama dengan jumlah baris").toBe(before.length);
    }).toPass({ timeout: 20_000 });
    expect(before.every((r) => Number.isFinite(r.waitingSeconds))).toBe(true);
    for (let i = 1; i < before.length; i++) {
      expect(before[i]!.waitingSeconds, `baris ${i + 1} menunggu lebih lama dari baris ${i}`).toBeLessThanOrEqual(before[i - 1]!.waitingSeconds);
    }
    const seed = before.filter((r) => !r.jrn);
    expect(seed.length).toBeGreaterThanOrEqual(2);
    expect(before[0]!.jrn, "baris teratas adalah review yang paling lama menunggu, bukan data JRN baru").toBe(false);
    approved = seed[0]!.title;
    nextTop = seed[1]!.title;
  });

  await j.step(2, "Buka baris teratas: konteks task, induk, PIC, dan pekerjaan yang diajukan", async () => {
    await queueRows(page).first().getByRole("link", { name: approved, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: approved })).toBeVisible();
    const showDetails = main.getByRole("button", { name: "Show details" });
    if (await showDetails.isVisible()) await showDetails.click();
    const samePerson = (await main.getByText("Submitted by (PIC)", { exact: true }).count()) > 0;
    const labels = samePerson ? ["Submitted by (PIC)", "Submitted", "Part of"] : ["Submitted by", "Submitted", "PIC", "Part of"];
    for (const label of labels) {
      await expect(main.getByText(label, { exact: true }).first()).toBeVisible();
    }
    const submitted = main.getByRole("region", { name: "Submitted work" });
    await expect(submitted).toBeVisible();
    await expect(submitted.getByRole("heading", { name: "Description" })).toBeVisible();
    await expect(submitted.getByRole("heading", { name: "Checklist" })).toBeVisible();
    const noteHeading = submitted.getByRole("heading", { name: samePerson ? /^Note$/ : /^Note from / });
    if (await noteHeading.count()) await expect(noteHeading.locator("xpath=following-sibling::*[1]")).not.toBeEmpty();
  });

  await j.step(3, "\"Approve task\", konfirmasi", async () => {
    await main.getByRole("button", { name: "Approve task" }).click();
    await page.getByRole("alertdialog", { name: `Approve task “${approved}”?` }).getByRole("button", { name: "Approve task" }).click();
    await expect(page.getByRole("status").filter({ hasText: `Approved “${approved}”` }).first()).toBeVisible();
  });

  await j.step(4, "Kembali ke antrean: baris hilang, badge −1, baris teratas = berikutnya yang paling lama menunggu", async () => {
    await openQueue();
    await expect(async () => {
      const after = await readQueue(page);
      const badgeAfter = await badge(page);
      expect(badgeAfter, "badge sama dengan jumlah baris").toBe(after.length);
      expect(titlesWith(after, approved), "baris yang disetujui hilang").toBe(titlesWith(before, approved) - 1);
      const newJrnRows = after.filter((r) => r.jrn).length - before.filter((r) => r.jrn).length;
      expect(badgeAfter, "badge berkurang 1 (di luar review JRN baru dari journey lain)").toBe(badgeBefore - 1 + newJrnRows);
      expect(after.find((r) => !r.jrn)?.title).toBe(nextTop);
      expect(after[0]!.title).toBe(nextTop);
    }).toPass({ timeout: 20_000 });
  });

  await j.step(5, "Buka baris teratas berikutnya: \"Request revision\" dengan catatan JRN", async () => {
    revised = nextTop;
    await queueRows(page).first().getByRole("link", { name: revised, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: revised })).toBeVisible();
    await main.getByRole("region", { name: "Decision" }).getByRole("textbox", { name: "Notes for the PIC" }).fill(note);
    await main.getByRole("button", { name: "Request revision" }).click();
    const confirm = page.getByRole("alertdialog");
    if (await confirm.isVisible().catch(() => false)) await confirm.getByRole("button", { name: /Request revision/ }).click();
    await expect(page.getByRole("status").filter({ hasText: `Revision requested for “${revised}”` }).first()).toBeVisible();
  });

  await j.step(6, "Show › Decided: task yang disetujui berstatus Done", async () => {
    await openQueue();
    await page.getByRole("combobox", { name: "Show" }).click();
    await page.getByRole("option", { name: "Decided" }).click();
    const row = decidedRows().filter({ hasText: approved }).first();
    await expect(row).toContainText("Approved");
    await row.getByRole("link", { name: approved }).click();
    await page.getByRole("link", { name: "Task page" }).click();
    await expect(main.getByRole("heading", { level: 1, name: approved })).toBeVisible();
    await expect(main.getByText("Done", { exact: true }).first()).toBeVisible();
  });

  await j.step(7, "Task yang direvisi: kembali In progress dengan \"Revision requested\" dan catatan revisi di riwayatnya", async () => {
    await openQueue();
    await page.getByRole("combobox", { name: "Show" }).click();
    await page.getByRole("option", { name: "Decided" }).click();
    const row = decidedRows().filter({ hasText: revised }).first();
    await expect(row).toContainText("Revision requested");
    await row.getByRole("link", { name: revised }).click();
    await page.getByRole("link", { name: "Task page" }).click();
    await expect(main.getByRole("heading", { level: 1, name: revised })).toBeVisible();
    await expect(main.getByText("In progress", { exact: true }).first()).toBeVisible();
    await expect(main.getByRole("alert").filter({ hasText: "Revision requested" })).toContainText(note);
    await expect(main.getByRole("region", { name: "Review history" }).getByText(note)).toBeVisible();
  });
});
