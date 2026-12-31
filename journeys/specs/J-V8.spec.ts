import { expectPanel, goalRow, goalTab, openGoalTab, openGoals, openMission, revealGoal, toast } from "../lib/division";
import { expect, test } from "../lib/journey";
import { goalMap, mapCard, mapFold, pressMapControl, unfoldInMap } from "../lib/new-work";

const MISSION = /^Mission 3: Layanan andal/;
const MISSION_NAME = "Layanan andal";
const OBJECTIVE = "Menjaga layanan operasional tepat waktu";
const KPI = "Tiket selesai tepat waktu";

test("J-V8 Membaca peta tujuan divisi dan menambah objective dari peta", async ({ j, page }) => {
  await j.login("supervisor");
  const main = page.getByRole("main");
  const year = String(new Date().getFullYear());
  const name = `${j.uid("objective peta")} ${j.project}`;
  const objective = mapCard(page, `Objective: ${OBJECTIVE}`);
  const kpi = mapCard(page, `KPI: ${KPI}`);
  const added = mapCard(page, `Objective: ${name}`);

  await j.step(1, "Goals › tab Map; buka lipatan Mission 3 bila terlipat", async () => {
    await openGoals(j);
    await expect(main.getByRole("combobox", { name: "Year" })).toHaveText(new RegExp(`^${year}`));
    await openGoalTab(page, "Map");
    await expect(page).toHaveURL(/\/division\/map(\?|$)/);
    await expect(goalMap(page)).toBeVisible();
    await expect(mapCard(page, /^Vision: /)).toHaveCount(1);
    await expect(mapCard(page, MISSION)).toHaveCount(1);
    await unfoldInMap(page, MISSION_NAME);
    await expect(objective).toHaveCount(1);
    await expect(kpi).toHaveCount(0);
    await expect(objective.getByRole("progressbar", { name: `Achievement of ${OBJECTIVE}` })).toBeAttached();
  });

  await j.step(2, "Buka dan lipat kartu objective, lalu lipat dan buka kartu misi", async () => {
    await expect(mapFold(page, "Expand", OBJECTIVE)).toHaveAttribute("aria-expanded", "false");
    await pressMapControl(mapFold(page, "Expand", OBJECTIVE));
    await expect(kpi).toHaveCount(1);
    await pressMapControl(mapFold(page, "Collapse", OBJECTIVE));
    await expect(kpi).toHaveCount(0);
    await pressMapControl(mapFold(page, "Expand", OBJECTIVE));
    await expect(kpi).toHaveCount(1);
    await pressMapControl(mapFold(page, "Collapse", MISSION_NAME));
    await expect(objective).toHaveCount(0);
    await pressMapControl(mapFold(page, "Expand", MISSION_NAME));
    await expect(objective).toHaveCount(1);
    await expect(kpi).toHaveCount(1);
  });

  await j.step(3, "Kartu Mission 3 › Add objective: misi dan tahun sudah terisi, simpan", async () => {
    await pressMapControl(mapCard(page, MISSION).getByRole("button", { name: "Add objective to mission 3" }));
    const dialog = page.getByRole("dialog", { name: "Add objective" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: /^Mission/ })).toHaveValue(/^3 · Layanan andal/);
    await expect(dialog.getByRole("combobox", { name: /^Year/ })).toHaveText(new RegExp(`^${year}`));
    await dialog.getByRole("textbox", { name: /^Objective name/ }).fill(name);
    await dialog.getByRole("button", { name: "Add objective" }).click();
    await expect(dialog).toBeHidden();
    await expect(toast(page, "Objective added")).toBeVisible();
    await expect(page).toHaveURL(/\/division\/map(\?|$)/);
    await expect(added).toHaveCount(1);
  });

  await j.step(4, "Tab Division goals: objective baru ada di daftar dan di panel Mission 3", async () => {
    await openGoalTab(page, "Division goals");
    await expect(page).toHaveURL(/\/division(\?|$)/);
    await revealGoal(page, goalRow(page, name));
    const mission = await openMission(page, "Layanan andal");
    await expect(mission.getByRole("link", { name, exact: true })).toBeVisible();
  });

  await j.step(5, "Muat ulang: objective tetap di panel misi dan tampil di Map; kartunya membuka panel objective", async () => {
    await j.reload();
    await expect(goalTab(page, "Division goals")).toHaveAttribute("aria-selected", "true");
    await expect((await expectPanel(page, /^Layanan andal/)).getByRole("link", { name, exact: true })).toBeVisible();
    await openGoalTab(page, "Map");
    await unfoldInMap(page, MISSION_NAME);
    await expect(added).toHaveCount(1);
    await pressMapControl(added.getByRole("link", { name, exact: true }));
    await expectPanel(page, name);
  });
});
