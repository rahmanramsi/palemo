import type { Page } from "@playwright/test";
import { addObjective, expectObjectiveOpen, goalReader, openMission, openMyDivision, openObjective } from "../lib/division";
import { expect, test } from "../lib/journey";
import { pickPeople } from "../lib/people";
import { kpiRow, openEntry, openMyKpis, otherKpi, saveEntries } from "../lib/my-kpis";

const kpiItem = (page: Page, name: string) => {
  const kpis = page.getByRole("region", { name: "KPIs" });
  return kpis.getByRole("row").or(kpis.getByRole("listitem")).filter({ hasText: name });
};

test("J-V0 Menambah KPI dengan PIC lalu PIC mengisi realisasinya", async ({ j, page }) => {
  const objective = j.uid("objective V0");
  const kpi = `${objective} · KPI`;
  const main = page.getByRole("main");
  const coverage = goalReader(page).getByText(/^Measured \d+ of \d+ KPIs?/);

  await j.login("supervisor");

  await j.step(1, "Misi Layanan andal › Add objective: objective JRN tampil di daftar", async () => {
    await openMyDivision(j);
    await expect(page.getByRole("heading", { level: 2, name: "Objectives 2026" })).toBeVisible();
    await addObjective(page, "Layanan andal", objective);
  });

  await j.step(2, "Misi Layanan andal › baris objective › Add KPI: definisi, baseline 0, target 100, bulanan, PIC Dev Staff", async () => {
    const section = await openMission(page, "Layanan andal");
    const toggle = section.getByRole("button", { name: new RegExp(`^KPIs of ${objective}, \\d+$`) });
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await section.getByRole("button", { name: `Add KPI to ${objective}`, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Add KPI" })).toBeVisible();
    await page.getByRole("textbox", { name: /^KPI name/ }).fill(kpi);
    await page.getByRole("textbox", { name: "Definition" }).fill("Persentase permintaan JRN yang selesai dalam SLA");
    await page.getByRole("textbox", { name: "Unit" }).fill("%");
    await page.getByRole("textbox", { name: "Starting value" }).fill("0");
    await page.getByRole("textbox", { name: "Target" }).fill("100");
    await expect(page.getByRole("combobox", { name: /^Frequency/ })).toHaveText(/Monthly/);
    await pickPeople(j, main, "Person in charge", ["Dev Staff"]);
    await expect(main.getByRole("button", { name: "Remove Dev Staff", exact: true })).toBeVisible();
    await main.getByRole("button", { name: "Add KPI", exact: true }).click();
    await expect(section.getByRole("link", { name: kpi, exact: true })).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  await j.step(3, "Buka objective, muat ulang: KPI tampil dengan target, \"Measured 0 of 1\" tampil; Detail KPI menampilkan PIC", async () => {
    await openObjective(page, objective);
    await j.reload();
    const row = kpiItem(page, kpi);
    await expect(row).toContainText(/100/);
    await expect(coverage).toHaveText(/^Measured 0 of 1 KPI/);
    await row.getByRole("link", { name: kpi, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await expect(main.getByRole("term").filter({ hasText: /^Person in charge$/ }).locator("xpath=following-sibling::*[1]")).toContainText("Dev Staff");
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: objective }).click();
    await expectObjectiveOpen(page, objective);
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
    await openMyDivision(j);
    await openObjective(page, objective);
    await expect(goalReader(page).getByRole("progressbar", { name: "Achievement", exact: true })).toHaveAttribute("aria-valuetext", /\d+%/);
    await expect(coverage).toHaveCount(0);
    await expect(kpiItem(page, kpi)).toContainText("60");
  });
});
