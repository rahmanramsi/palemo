import { expect, test, type Role } from "../lib/journey";
import { dropPeople, pickPeople, picSummary } from "../lib/people";

const PREPARED_KPI = "Laporan audit internal selesai";
const PERIODS_TO_EMPTY = ["Oct 2026", "Nov 2026"];
const ACCOUNT_BY_PIC: Record<string, Role> = { "Dev Staff": "staff", "Dev Supervisor": "supervisor" };

const inTwoDays = () => {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return {
    typed: d.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }),
    shown: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
  };
};

test("J-V4 Menindaklanjuti KPI berisiko yang belum diisi dengan task untuk PIC-nya", async ({ j, page }) => {
  const title = j.uid("tindak lanjut V4");
  const due = inTwoDays();
  const main = page.getByRole("main");
  let kpiName = "";
  let pic = "";

  await j.login("supervisor");

  await j.step(1, `Siapkan data: My work › My KPIs › "${PREPARED_KPI}", hapus realisasi ${PERIODS_TO_EMPTY.join(" dan ")}`, async () => {
    await j.nav("My work");
    await page.getByRole("region", { name: /^My KPIs/ }).getByRole("link", { name: PREPARED_KPI, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: PREPARED_KPI })).toBeVisible();
    const showAll = page.getByRole("button", { name: /^Show all periods/ });
    if (await showAll.isVisible()) await showAll.click();
    for (const period of PERIODS_TO_EMPTY) {
      const edit = page.getByRole("button", { name: `Edit actual for ${period}` });
      if (await edit.isVisible()) {
        await edit.click();
        const dialog = page.getByRole("dialog").filter({ has: page.getByRole("textbox", { name: /^Value/ }) });
        await dialog.getByRole("button", { name: "Delete actual" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Delete actual" }).click();
        await expect(dialog).toHaveCount(0);
      }
      await expect(page.getByRole("button", { name: `Record actual for ${period}` })).toBeVisible();
    }
  });

  await j.step(2, "My division › Operations › KPIs: Risk \"At risk\" dan Period actual \"Needs actual\"", async () => {
    await j.nav("My division");
    const operations = main.getByRole("heading", { level: 1, name: "Operations", exact: true });
    const switcher = main.getByRole("combobox", { name: "Switch division" });
    await expect(operations.or(switcher).first()).toBeVisible();
    if (!(await operations.isVisible())) {
      await switcher.click();
      await page.getByRole("option", { name: "Operations", exact: true }).click();
    }
    await expect(operations).toBeVisible();
    await page.getByRole("navigation", { name: "Division" }).getByRole("link", { name: "KPIs" }).click();
    await expect(operations).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "KPIs 2026" })).toBeVisible();
    await page.getByRole("combobox", { name: "Risk" }).click();
    await page.getByRole("option", { name: "At risk" }).click();
    await page.getByRole("combobox", { name: "Period actual" }).click();
    await page.getByRole("option", { name: "Needs actual" }).click();
    await expect(page.getByRole("combobox", { name: "Risk" })).toHaveText(/At risk/);
    await expect(page.getByRole("combobox", { name: "Period actual" })).toHaveText(/Needs actual/);
    const rows = page.getByRole("table", { name: "KPIs 2026" }).getByRole("rowgroup").nth(1).getByRole("row");
    await expect(rows.first()).toBeVisible();
    const n = await rows.count();
    for (let i = 0; i < n; i++) {
      await expect(rows.nth(i).getByRole("cell").last()).toHaveText("At risk");
      await expect(rows.nth(i).getByRole("rowheader")).toContainText(/Actual (overdue|due)/);
    }
    await expect(rows.getByRole("rowheader").getByRole("link", { name: PREPARED_KPI, exact: true })).toBeVisible();
    kpiName = PREPARED_KPI;
  });

  await j.step(3, `Buka "${PREPARED_KPI}": PIC, risiko, dan tren`, async () => {
    await page.getByRole("table", { name: "KPIs 2026" }).getByRole("link", { name: kpiName, exact: true }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: kpiName })).toBeVisible();
    await expect(main.getByText("At risk").first()).toBeVisible();
    const picValue = main.getByRole("term").filter({ hasText: /^Person in charge$/ }).locator("xpath=following-sibling::*[1]");
    pic = ((await picSummary(picValue).textContent()) ?? "").replace(/^PIC: /, "").trim();
    expect(Object.keys(ACCOUNT_BY_PIC), `PIC "${pic}" harus akun yang bisa masuk`).toContain(pic);
    await expect(page.getByRole("img", { name: "Actual to date and expected value per period" })).toBeVisible();
  });

  await j.step(4, "Tasks › Create task: untuk PIC, tenggat 2 hari lagi", async () => {
    await main.getByRole("region", { name: "Tasks" }).getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await pickPeople(j, dialog, "PIC", [pic]);
    await dropPeople(dialog, ["Dev Supervisor"].filter((n) => n !== pic));
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await dialog.getByRole("textbox", { name: "Due date" }).fill(due.typed);
    await dialog.getByRole("textbox", { name: "Due date" }).press("Tab");
    await expect(dialog.getByRole("textbox", { name: "Due date" })).toHaveValue(due.shown);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
  });

  await j.step(5, "Muat ulang: task tercatat di KPI dengan penerima PIC dan tenggatnya", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: kpiName })).toBeVisible();
    const item = main.getByRole("region", { name: "Tasks" }).getByRole("listitem").filter({ hasText: title });
    await expect(item).toBeVisible();
    await expect(item).toContainText(pic);
    await expect(item).toContainText(`Due ${due.shown}`);
  });

  const picIsSupervisor = pic === "Dev Supervisor";
  if (!picIsSupervisor) {
    await j.step(6, "Supervisor keluar; PIC masuk", async () => {
      await j.account("Sign out");
      await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    });
    await j.login(ACCOUNT_BY_PIC[pic] ?? "staff", { as: `PIC KPI (${pic})` });
  }

  await j.step(7, "PIC membuka My work › Due \"All open\": task tampil dengan asal KPI", async () => {
    if (picIsSupervisor) await j.nav("My work");
    await main.getByRole("combobox", { name: "Due" }).click();
    await page.getByRole("option", { name: "All open" }).click();
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    const card = main.getByRole("region", { name: "Tasks", exact: true }).getByRole("article").filter({ hasText: title });
    await expect(card).toBeVisible();
    await expect(card).toContainText(new RegExp(`KPI\\s*${kpiName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    await expect(card).toContainText(`Due ${due.shown}`);
  });
});
