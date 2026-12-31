import { currentYear } from "../lib/calendar";
import { aboutDivision, chooseDivisionMenu, closeAboutDivision, addObjectiveDialog, chooseYear, closePanel, expectObjectiveOpen, goalRow, objectivePanel, openGoals, openMission, revealGoal } from "../lib/division";
import { expect, test } from "../lib/journey";

const YEAR = currentYear() + 1;

test("J-K1 Mengubah visi, menambah misi, membuat objective tahun depan", async ({ j, page }) => {
  await j.login("supervisor");
  const mission = j.uid("misi");
  const objective = j.uid("objective");
  const stamp = mission.replace("JRN misi ", "");
  let vision = "";

  async function expectVisionAndMission() {
    await expect((await aboutDivision(page)).getByText(vision)).toBeVisible();
    await closeAboutDivision(page);
    const panel = await openMission(page, mission);
    await expect(panel.getByText(/^Mission \d+ · \d{4}$/)).toBeVisible();
    await closePanel(page);
  }

  await j.step(1, "Tujuan › Lainnya › \"Edit vision and missions\": ubah visi, Add mission JRN, simpan sekali", async () => {
    await openGoals(j);
    await expect(page.getByRole("heading", { level: 1, name: "Goals" })).toBeVisible();
    await chooseDivisionMenu(page, /^Edit vision and missions$/);
    const dialog = page.getByRole("dialog", { name: "Edit vision and missions" });
    const visionBox = dialog.getByRole("textbox", { name: "Vision", exact: true });
    const base = (await visionBox.inputValue()).replace(/ JRN.*$/, "");
    vision = `${base} JRN ${stamp}`;
    await visionBox.fill(vision);
    await dialog.getByRole("button", { name: "Add mission", exact: true }).click();
    const missionBox = dialog.getByRole("textbox", { name: /^Mission \d+$/ }).last();
    await expect(missionBox).toBeFocused();
    await expect(missionBox).toHaveValue("");
    await missionBox.fill(mission);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expectVisionAndMission();
  });

  await j.step(2, `Ganti Year di bar atas ke ${YEAR}`, async () => {
    await chooseYear(page.getByRole("main"), YEAR);
  });

  await j.step(3, "Baris misi baru › Add objective: Year dan Mission sudah terisi; objective tampil di daftar, lalu buka", async () => {
    const dialog = await addObjectiveDialog(page, mission);
    await expect(dialog.getByRole("combobox", { name: /^Year/ })).toHaveText(new RegExp(String(YEAR)));
    await expect(dialog.getByRole("combobox", { name: /^Mission/ })).toHaveValue(new RegExp(mission));
    await dialog.getByRole("textbox", { name: /^Objective name/ }).fill(objective);
    await dialog.getByRole("button", { name: "Add objective" }).click();
    await expect(dialog).toBeHidden();
    await expect(goalRow(page, objective)).toBeVisible();
    await goalRow(page, objective).click();
    await expectObjectiveOpen(page, objective);
    await expect(objectivePanel(page).getByRole("link", { name: mission, exact: true })).toBeVisible();
  });

  await j.step(4, `Muat ulang, lalu buka Goals lagi: misi, visi, objective ${YEAR} tetap`, async () => {
    await j.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Goals" })).toBeVisible();
    await expectObjectiveOpen(page, objective);
    await expect(page.getByRole("combobox", { name: "Year" })).toHaveText(new RegExp(String(YEAR)));
    await openGoals(j);
    await expectVisionAndMission();
    await chooseYear(page.getByRole("main"), YEAR);
    await revealGoal(page, goalRow(page, objective));
  });
});
