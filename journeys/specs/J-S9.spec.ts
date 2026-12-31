import type { Locator, Page } from "@playwright/test";
import { definitionOf } from "../lib/facts";
import { expect, test } from "../lib/journey";
import { backToObjective, expectObjectiveOpen, goalActions, goalList, objectiveKpi, objectivePanel, openGoals, openMission, openObjectiveKpi, switchDivision } from "../lib/division";
import { openMoreMenu } from "../lib/new-work";

const OBJECTIVE = "Menjaga layanan operasional tepat waktu";
const MY_KPI = "Tiket selesai tepat waktu";
const OTHERS_KPI = "Skor kepuasan pelanggan";
const EDIT_CONTROLS = [
  /^(Create|Add) objective/,
  /^Edit objective$/,
  /^Delete objective$/,
  /^Add KPI/,
  /^Edit KPI$/,
  /^Delete KPI$/,
  /^(Add|Edit) vision/,
  /^(Add|Edit) mission/,
  /^Choose supervisor$/,
  /^Import from Excel$/,
];

test("J-S9 Melihat kontribusi KPI saya di objective divisi (baca saja)", async ({ j, page }) => {
  await j.login("staff");
  const main = page.getByRole("main");
  const kpiItem = (name: string) => objectiveKpi(page, name);

  await j.step(1, "Goals (Switch division › Operations bila perlu): objective tahun ini, tanpa kontrol ubah", async () => {
    await switchDivision(j, "Operations");
    await openGoals(j);
    await expect(goalList(page)).toBeVisible();
    await expectNoEditControls(main);
    const menu = await openMoreMenu(main);
    await expect(menu.getByRole("menuitem")).toHaveText(["About division", "Open activity", "Export Excel"]);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  });

  await j.step(2, `Temukan objective "${OBJECTIVE}" di misinya, dengan capaian; buka KPI-nya di panel misi`, async () => {
    const mission = await openMission(page, "Layanan andal");
    const row = mission.getByRole("row").filter({ has: page.getByRole("link", { name: OBJECTIVE, exact: true }) });
    await expect(row).toBeVisible();
    await expect(row.getByRole("progressbar", { name: `Achievement of ${OBJECTIVE}` })).toHaveAttribute("aria-valuetext", /\d+%/);
    const toggle = row.getByRole("button", { name: new RegExp(`^KPIs of ${OBJECTIVE}, \\d+$`) });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(mission.getByRole("link", { name: MY_KPI, exact: true })).toBeVisible();
    await expectNoEditControls(main);
    await row.getByRole("link", { name: OBJECTIVE, exact: true }).click();
    await expectObjectiveOpen(page, OBJECTIVE);
  });

  await j.step(3, "Objective: KPI saya dan KPI orang lain tampil dengan capaian", async () => {
    await expect(objectivePanel(page).getByRole("progressbar", { name: "Achievement", exact: true })).toHaveAttribute("aria-valuetext", /\d+%/);
    const mine = kpiItem(MY_KPI);
    await expect(mine).toBeVisible();
    await expect(mine.getByRole("progressbar", { name: `Achievement of ${MY_KPI}` })).toHaveAttribute("aria-valuetext", /\d+%/);
    await expect(kpiItem(OTHERS_KPI)).toBeVisible();
  });

  await j.step(4, "Baca saja: tanpa kontrol ubah objective/KPI; KPI orang lain hanya punya Open activity", async () => {
    await expectNoEditControls(main);
    expect(await goalActions(kpiItem(OTHERS_KPI), OTHERS_KPI)).toEqual(["Open activity"]);
    expect(await goalActions(kpiItem(MY_KPI), MY_KPI)).toEqual(["Record actual", "Open activity"]);
  });

  await j.step(5, "Buka KPI saya: PIC saya dan bobot, tetap baca saja, kembali ke objective dengan Back", async () => {
    const kpi = await openObjectiveKpi(page, MY_KPI);
    await expect(definitionOf(kpi, "Person in charge")).toHaveText("Dev Staff");
    await expect(definitionOf(kpi, "Weight")).toHaveText(/^\d+%$/);
    await expectNoEditControls(main);
    await backToObjective(page, OBJECTIVE);
  });

  await j.step(6, "Buka KPI orang lain: PIC bukan saya, kembali ke objective", async () => {
    const kpi = await openObjectiveKpi(page, OTHERS_KPI);
    await expect(definitionOf(kpi, "Person in charge")).toBeVisible();
    await expect(definitionOf(kpi, "Person in charge")).not.toContainText("Dev Staff");
    await backToObjective(page, OBJECTIVE);
  });
});

async function expectNoEditControls(main: Locator) {
  const page: Page = main.page();
  for (const name of EDIT_CONTROLS) {
    await expect(main.getByRole("button", { name }).or(main.getByRole("link", { name })), `no "${name.source}" for staff`).toHaveCount(0);
  }
  await expect(page.getByRole("menuitem", { name: /^(Edit|Delete) / })).toHaveCount(0);
}
