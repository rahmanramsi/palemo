import { openDivisionSetup } from "./admin-users";
import { definitionOf } from "./facts";
import { expect, type Journey } from "./journey";

export async function createDivisionWithSupervisor(j: Journey, division: string, supervisor: string): Promise<void> {
  const page = j.page;
  const main = page.getByRole("main");
  await j.nav("Divisi");
  await page.getByRole("button", { name: "Buat divisi" }).click();
  const create = page.getByRole("dialog", { name: "Buat divisi", exact: true });
  await create.getByRole("textbox", { name: /^Nama divisi/ }).fill(division);
  await create.getByRole("button", { name: "Buat divisi" }).click();
  await expect(create).toBeHidden();
  await openDivisionSetup(j, division);
  await main.getByRole("button", { name: "Pilih supervisor" }).click();
  const add = page.getByRole("dialog", { name: "Pilih supervisor", exact: true });
  await add.getByRole("combobox", { name: /^Orang/ }).fill(supervisor);
  await page.getByRole("option", { name: new RegExp(`^${supervisor}`) }).first().click();
  await add.getByRole("button", { name: "Pilih supervisor" }).click();
  await expect(add).toBeHidden();
  await expect(definitionOf(main, "Supervisor")).toContainText(supervisor);
}
