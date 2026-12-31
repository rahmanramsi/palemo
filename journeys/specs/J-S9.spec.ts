import type { Locator, Page } from "@playwright/test";
import { definitionOf } from "../lib/facts";
import { expect, test } from "../lib/journey";
import { expectObjectiveOpen, goalList, openMission, switchDivision } from "../lib/division";
import { openDetailInfo } from "../lib/detail";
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
  const kpis = main.getByRole("region", { name: "KPIs" });
  const kpiItem = (name: string) => kpis.getByRole("listitem").filter({ has: page.getByRole("link", { name, exact: true }) });

  await j.step(1, "My division (Switch division › Operations bila perlu): objective tahun ini, tanpa kontrol ubah", async () => {
    await j.nav("My division");
    const operations = main.getByRole("heading", { level: 1, name: "Operations", exact: true });
    await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
    if (!(await operations.isVisible())) await switchDivision(j, "Operations");
    await expect(operations).toBeVisible();
    await expect(goalList(page)).toBeVisible();
    await expectNoEditControls(main);
    const menu = await openMoreMenu(main);
    await expect(menu.getByRole("menuitem")).toHaveText(["About division", "Open activity", "Export Excel"]);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  });

  await j.step(2, `Temukan objective "${OBJECTIVE}" di misinya, dengan capaian; buka KPI-nya di daftar`, async () => {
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
    await expect(main.getByRole("progressbar", { name: "Achievement", exact: true })).toHaveAttribute("aria-valuetext", /\d+%/);
    const mine = kpiItem(MY_KPI);
    await expect(mine).toBeVisible();
    await expect(mine.getByRole("progressbar", { name: `Achievement of ${MY_KPI}` })).toHaveAttribute("aria-valuetext", /\d+%/);
    await expect(kpiItem(OTHERS_KPI)).toBeVisible();
  });

  await j.step(4, "Baca saja: tanpa kontrol ubah objective/KPI; KPI orang lain tanpa aksi", async () => {
    await expectNoEditControls(main);
    await expect(kpiItem(OTHERS_KPI).getByRole("button", { name: `Actions for ${OTHERS_KPI}` })).toHaveCount(0);
    await expect(kpiItem(OTHERS_KPI).getByRole("button", { name: /^Record actual/ })).toHaveCount(0);
    await expect(kpiItem(MY_KPI).getByRole("button", { name: `Record actual for ${MY_KPI}` })).toBeVisible();
  });

  await j.step(5, "Buka KPI saya: PIC saya dan bobot, tetap baca saja, kembali ke objective lewat breadcrumb", async () => {
    await kpiItem(MY_KPI).getByRole("link", { name: MY_KPI, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: MY_KPI })).toBeVisible();
    await expect(definitionOf(main, "Person in charge")).toHaveText("Dev Staff");
    await openDetailInfo(main);
    await expect(definitionOf(main, "Weight")).toHaveText(/^\d+%$/);
    await expectNoEditControls(main);
    const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
    await breadcrumb.getByRole("link", { name: OBJECTIVE }).click();
    await expectObjectiveOpen(page, OBJECTIVE);
  });

  await j.step(6, "Buka KPI orang lain: PIC bukan saya, kembali ke objective", async () => {
    await kpiItem(OTHERS_KPI).getByRole("link", { name: OTHERS_KPI, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: OTHERS_KPI })).toBeVisible();
    await expect(definitionOf(main, "Person in charge")).not.toContainText("Dev Staff");
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: OBJECTIVE }).click();
    await expectObjectiveOpen(page, OBJECTIVE);
  });
});

async function expectNoEditControls(main: Locator) {
  const page: Page = main.page();
  for (const name of EDIT_CONTROLS) {
    await expect(main.getByRole("button", { name }).or(main.getByRole("link", { name })), `no "${name.source}" for staff`).toHaveCount(0);
  }
  await expect(page.getByRole("menuitem", { name: /^(Edit|Delete) / })).toHaveCount(0);
}
