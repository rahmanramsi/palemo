import { addKpi, createObjective, expectObjectiveOpen, expectPanel, openGoals } from "../lib/division";
import { expect, test, openActivity, closeActivity } from "../lib/journey";
import { kpiPanel, kpiRow, openEntry, openKpi, openMyKpis, otherKpi, periodFact, saveEntries } from "../lib/my-kpis";
import { pickPeople } from "../lib/people";

test("J-K8 PIC memperbaiki realisasi KPI yang salah diisi", async ({ j, page }) => {
  const objective = j.uid("objective K8");
  const kpi = `${objective} · KPI`;
  const wrongValue = "60";
  const correctValue = "85";
  const main = page.getByRole("main");
  let period = "";

  await j.login("supervisor");

  await j.step(1, "Supervisor membuat objective JRN dan KPI bulanan dengan PIC Dev Staff", async () => {
    await openGoals(j);
    await createObjective(page, "Layanan andal", objective);
    await addKpi(page, objective);
    await page.getByRole("textbox", { name: /^KPI name/ }).fill(kpi);
    await page.getByRole("textbox", { name: "Unit" }).fill("%");
    await page.getByRole("textbox", { name: "Starting value" }).fill("0");
    await page.getByRole("textbox", { name: "Target" }).fill("100");
    await pickPeople(j, main, "Person in charge", ["Dev Staff"]);
    await main.getByRole("button", { name: "Add KPI", exact: true }).click();
    await expectObjectiveOpen(page, objective);
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: "PIC KPI (Staff)" });

  await j.step(2, `My KPIs: isi periode berjalan, salah ketik ${wrongValue}`, async () => {
    await openMyKpis(j);
    await expect(kpiRow(page, kpi)).toBeVisible();
    const entry = await openEntry(page, kpi);
    period = entry.period;
    await entry.input.fill(wrongValue);
    await saveEntries(page, 1);
    await expect(otherKpi(page, kpi)).toContainText(`${wrongValue}%`);
  });

  await j.step(3, "Buka KPI itu dari daftar My KPIs", async () => {
    await openKpi(page, kpi);
    await expect(await periodFact(kpiPanel(page), period, "Actual")).toContainText(`${wrongValue}%`);
  });

  await j.step(4, `Periods: Edit actual periode itu, ganti menjadi ${correctValue}, simpan`, async () => {
    await kpiPanel(page).getByRole("button", { name: `Edit actual for ${period}` }).click();
    const dialog = page.getByRole("dialog", { name: "Edit actual" });
    const value = dialog.getByRole("textbox", { name: /^Value/ });
    await expect(value).toHaveValue(wrongValue);
    await value.fill(correctValue);
    await dialog.getByRole("textbox", { name: "Note" }).fill("JRN koreksi salah ketik");
    await dialog.getByRole("button", { name: "Save actual" }).click();
    await expect(dialog).toBeHidden();
    await expect(await periodFact(kpiPanel(page), period, "Actual")).toContainText(`${correctValue}%`);
  });

  await j.step(5, "Muat ulang: nilai terkoreksi tetap; Activity mencatat perubahan", async () => {
    await j.reload();
    await expectPanel(page, kpi);
    await expect(await periodFact(kpiPanel(page), period, "Actual")).toContainText(`${correctValue}%`);
    const activity = await openActivity(page, kpiPanel(page));
    const change = activity.getByRole("listitem").filter({ hasText: "Actual changed" }).first();
    await expect(change).toBeVisible();
    await expect(change).toContainText("Dev Staff");
    await expect(change).toContainText(`${period}`);
    await expect(change).toContainText(`${wrongValue} → ${correctValue}`);
    await closeActivity(page);
  });
});
