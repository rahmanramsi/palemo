import { expect, test } from "../lib/journey";

test("J-K1 Mengubah visi, menambah misi, membuat objective tahun depan", async ({ j, page }) => {
  await j.login("supervisor");
  const mission = j.uid("misi");
  const objective = j.uid("objective");
  const stamp = mission.replace("JRN misi ", "");
  let vision = "";

  async function openAbout() {
    const about = page.getByRole("region", { name: "About division" });
    const toggle = about.getByRole("button", { name: "About division" });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    return about;
  }

  async function expectMissionFullyInViewport() {
    const header = await openAbout();
    await expect(header.getByText(vision)).toBeVisible();
    const item = header.getByRole("listitem").filter({ hasText: mission });
    await item.scrollIntoViewIfNeeded();
    await expect(item).toBeVisible();
    await expect(item).toHaveText(new RegExp(`^\\d+\\s*${mission}$`));
    await expect(item).toBeInViewport({ ratio: 1 });
  }

  await j.step(1, "Buka \"About division\", Edit vision dan Add mission: ubah visi, tambah misi JRN", async () => {
    await expect(page.getByRole("heading", { level: 1, name: "Operations" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit vision and mission" })).toHaveCount(0);
    const header = await openAbout();
    await header.getByRole("button", { name: "Edit vision" }).click();
    const visionDialog = page.getByRole("dialog", { name: "Edit vision" });
    const visionBox = visionDialog.getByRole("textbox", { name: "Vision" });
    const base = (await visionBox.inputValue()).replace(/ JRN.*$/, "");
    vision = `${base} JRN ${stamp}`;
    await visionBox.fill(vision);
    await visionDialog.getByRole("button", { name: "Save vision" }).click();
    await expect(visionDialog).toBeHidden();
    await header.getByRole("button", { name: "Add mission" }).click();
    const missionDialog = page.getByRole("dialog", { name: "Add mission" });
    await missionDialog.getByRole("textbox", { name: "Mission" }).fill(mission);
    await missionDialog.getByRole("button", { name: "Add mission" }).click();
    await expect(missionDialog).toBeHidden();
    await expectMissionFullyInViewport();
  });

  await j.step(2, "Ganti filter Year ke 2027", async () => {
    await page.getByRole("combobox", { name: "Year" }).click();
    await page.getByRole("option", { name: "2027" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Objectives 2027" })).toBeVisible();
  });

  await j.step(3, "Create objective, pilih misi baru di dialog: judul JRN objective", async () => {
    const group = page.getByRole("region", { name: new RegExp(`^Mission \\d+ · ${mission}$`) });
    await expect(group).toBeVisible();
    await expect(group.getByRole("button", { name: /Create objective/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Create objective", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Create objective" });
    await dialog.getByRole("textbox", { name: /Objective name/ }).fill(objective);
    await expect(dialog.getByRole("combobox", { name: /^Year/ })).toHaveText(/2027/);
    const missionBox = dialog.getByRole("combobox", { name: /^Mission/ });
    await missionBox.click();
    await page.getByRole("option", { name: new RegExp(mission) }).click();
    await expect(missionBox).toHaveValue(new RegExp(mission));
    await dialog.getByRole("button", { name: "Create objective" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    await expect(page.getByText(new RegExp(`^\\d+ · ${mission}$`))).toBeVisible();
  });

  await j.step(4, "Muat ulang, lalu kembali ke Operations: misi, visi, objective 2027 tetap", async () => {
    await j.reload();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Operations", exact: true })).toBeVisible();
    await expect(page.getByRole("main").getByText("2027", { exact: true }).first()).toBeVisible();
    await page.getByRole("navigation", { name: /breadcrumb/i }).getByRole("link", { name: "Operations" }).click();
    await expectMissionFullyInViewport();
    if ((await page.getByRole("combobox", { name: "Year" }).textContent())?.trim() !== "2027") {
      await page.getByRole("combobox", { name: "Year" }).click();
      await page.getByRole("option", { name: "2027" }).click();
    }
    await expect(page.getByRole("heading", { level: 2, name: "Objectives 2027" })).toBeVisible();
    const group = page.getByRole("region", { name: new RegExp(`^Mission \\d+ · ${mission}$`) });
    await expect(group.getByRole("link", { name: objective })).toBeVisible();
  });
});
