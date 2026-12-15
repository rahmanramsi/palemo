import type { Page } from "@playwright/test";
import { expect, test } from "../lib/journey";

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

async function fillDate(page: Page, label: RegExp, utc: number) {
  const field = page.getByRole("main").getByRole("textbox", { name: label });
  await field.fill(typed(utc));
  await field.press("Tab");
  await expect(field).toHaveValue(shown(utc));
}

test("J-W7 Menyelesaikan project dan melihatnya di Project durations", async ({ j, page }) => {
  const project = j.uid("project W7");
  const type = j.uid("tipe W7");
  const today = zonedToday();
  const start = today - 8 * DAY_MS;
  const end = today + 2 * DAY_MS;
  const main = page.getByRole("main");
  const completedFact = () =>
    main.locator("dl > div").filter({ has: page.locator("dt", { hasText: /^Completed$/ }) });

  await j.login("supervisor");

  await j.step(1, `Projects › Create project JRN (Operations, tipe JRN, mulai ${shown(start)}, selesai ${shown(end)})`, async () => {
    await j.nav("Projects");
    await main.getByRole("link", { name: "Create project" }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Create project" })).toBeVisible();
    const division = main.getByRole("combobox", { name: /^Division/ });
    await expect(division.or(main.getByText("Division", { exact: true })).first()).toBeVisible();
    if (await division.count()) {
      if ((await division.inputValue()) !== "Operations") {
        await page.getByRole("button", { name: "Show divisions" }).click();
        await page.getByRole("option", { name: "Operations", exact: true }).click();
      }
      await expect(division).toHaveValue("Operations");
    } else {
      await expect(main).toContainText(/Division\s*Operations/);
    }
    await main.getByRole("textbox", { name: /^Project name/ }).fill(project);
    await main.getByRole("combobox", { name: "Project type" }).fill(type);
    await page.getByRole("option", { name: new RegExp(`^(Use “)?${type}”?$`) }).click();
    await fillDate(page, /^Start date/, start);
    await fillDate(page, /^End date/, end);
    await main.getByRole("button", { name: "Create project" }).click();
    await expect(main.getByRole("heading", { level: 1, name: project })).toBeVisible();
    await expect(main.getByText("Active", { exact: true }).first()).toBeVisible();
  });

  await j.step(2, "More actions › Complete project, konfirmasi", async () => {
    await main.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Complete project" }).click();
    const confirm = page.getByRole("alertdialog", { name: `Complete project “${project}”?` });
    await confirm.getByRole("button", { name: "Complete project" }).click();
    await expect(confirm).toBeHidden();
  });

  await j.step(3, "Muat ulang: status Completed dan fakta \"Completed ‹tanggal›, Dev Supervisor\"", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: project })).toBeVisible();
    await expect(completedFact()).toContainText(shown(today));
    await expect(completedFact()).toContainText("Dev Supervisor");
    await expect(main.getByText("Completed", { exact: true }).first()).toBeVisible();
  });

  await j.step(4, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("manager");

  await j.step(5, `More › Project durations, tipe "${type}": 1 project, durasi 8 hari, tepat waktu`, async () => {
    await j.nav("Project durations");
    await expect(main.getByRole("heading", { level: 1, name: "Project durations" })).toBeVisible();
    const picker = main.getByRole("combobox", { name: "Project type" });
    await picker.click();
    await picker.fill(type);
    await page.getByRole("option", { name: type, exact: true }).click();
    await expect(picker).toHaveValue(type);
    const rows = main.getByRole("table", { name: "Project durations per type" }).getByRole("rowgroup").nth(1).getByRole("row");
    await expect(rows).toHaveCount(1);
    const cells = rows.first().getByRole("cell");
    await expect(cells.nth(0), "Projects").toHaveText("1");
    await expect(cells.nth(1), "Average (days)").toHaveText("8");
    await expect(cells.nth(4), "Planned (days)").toHaveText("10");
    await expect(cells.nth(5), "On time").toHaveText("1 of 1");
  });

  await j.step(6, "Muat ulang: angka tetap", async () => {
    await j.reload();
    const rows = main.getByRole("table", { name: "Project durations per type" }).getByRole("rowgroup").nth(1).getByRole("row");
    await expect(rows).toHaveCount(1);
    await expect(rows.first().getByRole("cell").nth(1)).toHaveText("8");
  });
});
