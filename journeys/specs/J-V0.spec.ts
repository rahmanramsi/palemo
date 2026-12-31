import { addObjective, backToObjective, expectObjectiveOpen, objectiveKpi, objectivePanel, openGoals, openMission, openObjective, openObjectiveKpi } from "../lib/division";
import { definitionOf } from "../lib/facts";
import { expect, test } from "../lib/journey";
import { pickPeople } from "../lib/people";
import { kpiRow, openEntry, openMyKpis, otherKpi, saveEntries } from "../lib/my-kpis";

test("J-V0 Menambah KPI dengan PIC lalu PIC mengisi realisasinya", async ({ j, page }) => {
  const objective = j.uid("objective V0");
  const kpi = `${objective} · KPI`;
  const main = page.getByRole("main");
  const coverage = objectivePanel(page).getByText(/^Measured \d+ of \d+ KPIs?/);

  await j.login("supervisor");

  await j.step(1, "Goals › baris misi Layanan andal › Add objective: objective JRN tampil di daftar", async () => {
    await openGoals(j);
    await addObjective(page, "Layanan andal", objective);
  });

  await j.step(2, "Panel misi Layanan andal › baris objective › Add KPI: definisi, baseline 0, target 100, bulanan, PIC Dev Staff", async () => {
    const section = await openMission(page, "Layanan andal");
    const toggle = section.getByRole("button", { name: `KPIs of ${objective}, 1`, exact: true });
    const emptyToggle = section.getByRole("button", { name: `KPIs of ${objective}, 0`, exact: true });
    if ((await emptyToggle.getAttribute("aria-expanded")) !== "true") await emptyToggle.click();
    await section.getByRole("link", { name: `Add KPI to ${objective}`, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Add KPI" })).toBeVisible();
    await page.getByRole("textbox", { name: /^KPI name/ }).fill(kpi);
    await page.getByRole("textbox", { name: "Definition" }).fill("Persentase permintaan JRN yang selesai dalam SLA");
    await page.getByRole("textbox", { name: "Unit" }).fill("%");
    await page.getByRole("textbox", { name: "Starting value" }).fill("0");
    await page.getByRole("textbox", { name: "Target" }).fill("100");
    await expect(page.getByRole("combobox", { name: /^Frequency/ })).toHaveText(/Monthly/);
    await pickPeople(j, main, "PIC", ["Dev Staff"]);
    await expect(main.getByRole("button", { name: "Remove Dev Staff", exact: true })).toBeVisible();
    await main.getByRole("button", { name: "Add KPI", exact: true }).click();
    await expect(toggle).toBeVisible();
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(section.getByRole("link", { name: kpi, exact: true })).toBeVisible();
  });

  await j.step(3, "Buka objective, muat ulang: KPI tampil dengan target, \"Measured 0 of 1\" tampil; panel KPI menampilkan PIC", async () => {
    await openObjective(page, objective);
    await j.reload();
    await expectObjectiveOpen(page, objective);
    const row = objectiveKpi(page, kpi);
    await expect(row).toContainText(/100/);
    await expect(coverage).toHaveText(/^Measured 0 of 1 KPI/);
    const detail = await openObjectiveKpi(page, kpi);
    await expect(definitionOf(detail, "PIC")).toContainText("Dev Staff");
    await backToObjective(page, objective);
  });

  await j.step(4, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: "PIC KPI (Staff)" });

  await j.step(5, "My KPIs: KPI baru tampil dan bisa diisi", async () => {
    await openMyKpis(j);
    await expect(kpiRow(page, kpi)).toBeVisible();
    const entry = await openEntry(page, kpi);
    await entry.input.fill("60");
  });

  await j.step(6, "Simpan nilai 60; KPI ada di Other KPIs, juga setelah muat ulang", async () => {
    await saveEntries(page, 1);
    await expect(otherKpi(page, kpi)).toContainText("60%");
    await j.reload();
    await expect(kpiRow(page, kpi)).toBeVisible();
    await expect(otherKpi(page, kpi)).toContainText("60%");
  });

  await j.step(7, "Staff keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor");

  await j.step(8, "Supervisor membuka objective lagi: capaian terhitung dan \"Measured\" hilang karena semua KPI terukur", async () => {
    await openGoals(j);
    await openObjective(page, objective);
    await expect(objectivePanel(page).getByRole("progressbar", { name: "Achievement", exact: true })).toHaveAttribute("aria-valuetext", /\d+%/);
    await expect(coverage).toHaveCount(0);
    await expect(objectiveKpi(page, kpi)).toContainText("60");
  });
});
