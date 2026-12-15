import { expect, test } from "../lib/journey";
import type { Locator, Page } from "@playwright/test";

const ZONE = "Asia/Makassar";
const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function zonedToday(): number {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date()).split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

function typed(utc: number): string {
  const d = new Date(utc);
  return `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

function shown(utc: number): string {
  const d = new Date(utc);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function dayLabel(utc: number): RegExp {
  const d = new Date(utc);
  return new RegExp(`\\b${LONG_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}(st|nd|rd|th), ${d.getUTCFullYear()}\\b`);
}

test("J-M4 Durasi project selesai per tipe", async ({ j, page }) => {
  const main = page.getByRole("main");
  const type = `${j.uid("tipe")} ${j.project}`;
  const division = `${j.uid("durasi")} ${j.project}`;
  const today = zonedToday();
  const projects = [
    { name: `${j.uid("durasi 10 hari")} ${j.project}`, division: "Operations", start: today - 10 * DAY_MS, end: today + 2 * DAY_MS },
    { name: `${j.uid("durasi 20 hari")} ${j.project}`, division, start: today - 20 * DAY_MS, end: today - 2 * DAY_MS },
  ];
  const table = main.getByRole("table", { name: "Project durations per type" });
  const rows = table.getByRole("rowgroup").nth(1).getByRole("row");

  await j.login("admin");

  await j.step(1, `Admin membuat divisi "${division}" dengan supervisor Dev Supervisor`, async () => {
    await page.getByRole("button", { name: "Buat divisi" }).click();
    const create = page.getByRole("dialog", { name: "Buat divisi", exact: true });
    await create.getByRole("textbox", { name: /^Nama divisi/ }).fill(division);
    await create.getByRole("button", { name: "Buat divisi" }).click();
    await expect(create).toBeHidden();
    const heading = page.getByRole("heading", { level: 1, name: division });
    if (!(await heading.isVisible())) {
      await page.getByRole("searchbox", { name: "Cari" }).fill(division);
      await page.getByRole("table", { name: "Divisi" }).getByRole("link", { name: division, exact: true }).click();
    }
    await expect(heading).toBeVisible();
    await page.getByRole("button", { name: "Ubah supervisor" }).click();
    const sup = page.getByRole("dialog", { name: "Ubah supervisor", exact: true });
    await sup.getByRole("combobox", { name: "Supervisor" }).fill("Dev Supervisor");
    await page.getByRole("option", { name: /^Dev Supervisor/ }).click();
    await sup.getByRole("button", { name: "Simpan supervisor" }).click();
    await expect(sup).toBeHidden();
    await j.account("Keluar");
  });

  await j.login("manager");

  for (const [i, p] of projects.entries()) {
    await j.step(2 + i, `Buat project "${p.name}" (${p.division}, tipe JRN, mulai ${shown(p.start)}) lalu Complete project`, async () => {
      await createProject(page, j, p, type);
      await main.getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: "Complete project" }).click();
      const confirm = page.getByRole("alertdialog", { name: `Complete project “${p.name}”?` });
      await confirm.getByRole("button", { name: "Complete project" }).click();
      await expect(confirm).toBeHidden();
      await expect(
        main.locator("dl > div").filter({ has: page.locator("dt", { hasText: /^Completed$/ }) }),
      ).toContainText("Dev Manager");
    });
  }

  await j.step(4, `More › Project durations, filter tipe "${type}": rata-rata 15, median 15, 10 to 20`, async () => {
    await j.nav("Project durations");
    await expect(main.getByRole("heading", { level: 1, name: "Project durations" })).toBeVisible();
    await chooseType(page, main, type);
    await expect(rows).toHaveCount(1);
    await expectRow(rows.first(), { count: "2", average: "15", median: "15", range: "10 to 20", planned: "15", onTime: "1 of 2" });
  });

  await j.step(5, "Persempit ke divisi Operations: satu project, 10/10", async () => {
    await main.getByRole("combobox", { name: "Division" }).click();
    await page.getByRole("option", { name: "Operations", exact: true }).click();
    await expect(rows).toHaveCount(1);
    await expectRow(rows.first(), { count: "1", average: "10", median: "10", range: "10", planned: "12", onTime: "1 of 1" });
  });

  await j.step(6, "Muat ulang: filter dan angka tetap", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: "Project durations" })).toBeVisible();
    await expect(rows).toHaveCount(1);
    await expectRow(rows.first(), { count: "1", average: "10", median: "10", range: "10", planned: "12", onTime: "1 of 1" });
  });

  await j.step(7, `Rentang selesai hanya ${shown(today - DAY_MS)} (pemilih rentang): keadaan kosong dengan "Clear filters"`, async () => {
    await expect(main.getByText(/MM\/DD\/YYYY/)).toHaveCount(0);
    await main.getByRole("button", { name: /^Completion date: / }).click();
    const picker = page.getByRole("dialog", { name: "Completion date" });
    const day = picker.getByRole("button", { name: dayLabel(today - DAY_MS) });
    await day.click();
    await day.click();
    await expect(picker).toBeHidden();
    await expect(main.getByRole("button", { name: `Completion date: ${shown(today - DAY_MS)}` })).toBeVisible();
    await expect(main.getByText("No results for these filters")).toBeVisible();
    await expect(table).toHaveCount(0);
    await expect(main.getByRole("button", { name: "Clear filters" })).toBeVisible();
  });

  await j.step(8, "Clear filters: tabel semua tipe kembali", async () => {
    await main.getByRole("button", { name: "Clear filters" }).click();
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(1);
    await expect(rows.filter({ has: page.getByRole("rowheader", { name: type, exact: true }) })).toHaveCount(1);
  });
});

async function createProject(
  page: Page,
  j: { nav(label: string): Promise<void> },
  p: { name: string; division: string; start: number; end: number },
  type: string,
) {
  const main = page.getByRole("main");
  await j.nav("Projects");
  await main.getByRole("link", { name: "Create project" }).click();
  await expect(main.getByRole("heading", { level: 1, name: "Create project" })).toBeVisible();
  await main.getByRole("combobox", { name: /^Division/ }).fill(p.division);
  await page.getByRole("option", { name: p.division, exact: true }).click();
  await main.getByRole("textbox", { name: /^Project name/ }).fill(p.name);
  await main.getByRole("combobox", { name: "Project type" }).fill(type);
  await page.getByRole("option", { name: new RegExp(`^(Use “)?${type}”?$`) }).click();
  const start = main.getByRole("textbox", { name: /^Start date/ });
  await start.fill(typed(p.start));
  await start.press("Tab");
  await expect(start).toHaveValue(shown(p.start));
  const end = main.getByRole("textbox", { name: /^End date/ });
  await end.fill(typed(p.end));
  await end.press("Tab");
  await expect(end).toHaveValue(shown(p.end));
  await main.getByRole("button", { name: "Create project" }).click();
  await expect(main.getByRole("heading", { level: 1, name: p.name })).toBeVisible({ timeout: 20_000 });
}

async function chooseType(page: Page, main: Locator, type: string) {
  const picker = main.getByRole("combobox", { name: "Project type" });
  await picker.click();
  await picker.fill(type);
  await page.getByRole("option", { name: type, exact: true }).click();
  await expect(picker).toHaveValue(type);
}

async function expectRow(
  row: Locator,
  v: { count: string; average: string; median: string; range: string; planned: string; onTime: string },
) {
  const cells = row.getByRole("cell");
  await expect(cells.nth(0), "Projects").toHaveText(v.count);
  await expect(cells.nth(1), "Average (days)").toHaveText(v.average);
  await expect(cells.nth(2), "Median (days)").toHaveText(v.median);
  await expect(cells.nth(3), "Shortest to longest (days)").toHaveText(v.range);
  await expect(cells.nth(4), "Planned (days)").toHaveText(v.planned);
  await expect(cells.nth(5), "On time").toHaveText(v.onTime);
}
