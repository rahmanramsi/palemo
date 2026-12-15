import type { Page } from "@playwright/test";
import { expect, test, openActivity, closeActivity } from "../lib/journey";
import { dropPeople, pickPeople, picSummary } from "../lib/people";

const RECIPIENT = "W2 Smoke Staff";
const RECIPIENT_EMAIL = "w2staff-coordsmoke-1796962515@palemo.test";

const nextWeekDue = () => {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return {
    typed: d.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }),
    shown: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
  };
};

type Counts = { staff: number; recipient: number; total: number };

const totalDueThisWeek = async (page: Page) => {
  const text = (await page.getByRole("main").innerText()).replace(/,/g, "");
  const m = /Due this week\s+(\d+)/.exec(text);
  return m ? Number(m[1]) : NaN;
};

const personDue = async (page: Page, isMobile: boolean, name: string) => {
  if (isMobile) {
    const card = page.getByRole("main").getByRole("listitem").filter({ hasText: name }).first();
    const value = card.getByRole("term").filter({ hasText: /^Due this week$/ }).locator("xpath=following-sibling::*[1]");
    return Number((await value.innerText()).replace(/,/g, ""));
  }
  const row = page.getByRole("table", { name: "Workload per person" }).getByRole("row").filter({
    has: page.getByRole("rowheader", { name: new RegExp(`^${name}`) }),
  });
  return Number((await row.getByRole("cell").nth(1).innerText()).replace(/,/g, ""));
};

test("J-V3 Memindahkan task dari anggota yang padat ke anggota lain lewat Workload", { tag: "@mobile" }, async ({ j, page }) => {
  const title = `${j.uid("beban V3")} ${j.project}`;
  const due = nextWeekDue();
  const main = page.getByRole("main");
  const week = page.getByRole("group", { name: "Week" });
  let before: Counts = { staff: 0, recipient: 0, total: 0 };

  const readCounts = async (): Promise<Counts> => ({
    staff: await personDue(page, j.isMobile, "Dev Staff"),
    recipient: await personDue(page, j.isMobile, RECIPIENT),
    total: await totalDueThisWeek(page),
  });

  const openWorkloadNextWeek = async () => {
    await j.nav("Workload");
    await expect(page.getByRole("heading", { level: 1, name: "Workload" })).toBeVisible();
    const division = main.getByRole("combobox", { name: "Division" }).first();
    if ((await division.inputValue()) !== "Operations") {
      await page.getByRole("button", { name: "Show divisions" }).click();
      await page.getByRole("option", { name: "Operations", exact: true }).click();
    }
    await expect(division).toHaveValue("Operations");
    await week.getByRole("button", { name: "Next week" }).click();
    await expect(week.getByRole("button", { name: "This week" })).toBeEnabled();
    await j.settle();
  };

  await j.login("supervisor");

  await j.step(1, "Siapkan data: task JRN untuk Dev Staff dengan tenggat minggu depan", async () => {
    await j.nav("My work");
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await pickPeople(j, dialog, "PIC", ["Dev Staff"]);
    await dropPeople(dialog, ["Dev Supervisor"]);
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await dialog.getByRole("textbox", { name: "Due date" }).fill(due.typed);
    await dialog.getByRole("textbox", { name: "Due date" }).press("Tab");
    await expect(dialog.getByRole("textbox", { name: "Due date" })).toHaveValue(due.shown);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });

  await j.step(2, "More › Workload › Operations, minggu depan: catat angka Dev Staff, penerima, dan total", async () => {
    await openWorkloadNextWeek();
    before = await readCounts();
    expect(before.staff).toBeGreaterThanOrEqual(1);
    expect(Number.isNaN(before.total)).toBe(false);
  });

  await j.step(3, `Workload: baris Dev Staff › Open tasks › buka task, ubah penerima ke ${RECIPIENT}`, async () => {
    await main.getByRole("button", { name: /^Dev Staff\b/ }).first().click();
    const sheet = page.getByRole("dialog", { name: /^Open tasks · Dev Staff/ });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("Operations");
    const taskLink = sheet.getByRole("link", { name: title, exact: true });
    const loadMore = sheet.getByRole("button", { name: "Load more tasks" });
    await expect(sheet.getByRole("list", { name: "Open tasks" })).toBeVisible();
    for (let more = 0; more < 20 && !(await taskLink.isVisible()); more++) {
      await expect(loadMore).toBeVisible();
      await loadMore.click();
      await j.settle();
    }
    await expect(sheet.getByRole("listitem").filter({ has: page.getByRole("link", { name: title, exact: true }) })).toContainText(`Due ${due.shown}`);
    await taskLink.click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await main.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: /^Edit PIC(, reviewer)? and dates$/ }).click();
    const dialog = page.getByRole("dialog", { name: "Edit PIC and dates" });
    await expect(dialog.getByRole("button", { name: "Remove Dev Staff", exact: true })).toBeVisible();
    await pickPeople(j, dialog, "PIC", [RECIPIENT]);
    await dropPeople(dialog, ["Dev Staff"]);
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(picSummary(main)).toHaveText(new RegExp(`^PIC: ${RECIPIENT}[^,]*$`));
  });

  await j.step(4, "Activity task mencatat perubahan penerima oleh Dev Supervisor", async () => {
    await j.reload();
    const activity = await openActivity(page);
    const entry = activity.getByRole("listitem").filter({ hasText: "Dev Supervisor" }).filter({ hasText: RECIPIENT }).first();
    await expect(entry).toBeVisible();
    await expect(entry).toContainText("PIC");
    await expect(entry).toContainText("Dev Staff");
    await closeActivity(page);
  });

  await j.step(5, "Workload minggu depan, muat ulang: Dev Staff −1, penerima +1, total tetap", async () => {
    await openWorkloadNextWeek();
    await j.reload();
    await expect(async () => {
      const after = await readCounts();
      expect(after).toEqual({ staff: before.staff - 1, recipient: before.recipient + 1, total: before.total });
    }).toPass({ timeout: 15_000 });
  });

  await j.step(6, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: `Penerima (${RECIPIENT})`, email: RECIPIENT_EMAIL });

  await j.step(7, "Penerima: My work › Due \"All open\" menampilkan task itu", async () => {
    await main.getByRole("combobox", { name: "Due" }).click();
    await page.getByRole("option", { name: "All open" }).click();
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    const card = main.getByRole("region", { name: "Tasks", exact: true }).getByRole("article").filter({ hasText: title });
    await expect(card).toBeVisible();
    await expect(card).toContainText(`Due ${due.shown}`);
  });
});
