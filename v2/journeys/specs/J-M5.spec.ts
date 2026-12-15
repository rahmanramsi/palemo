import { expect, test } from "../lib/journey";

test("J-M5 Membuat template project", async ({ j, page }) => {
  await j.login("manager");
  const main = page.getByRole("main");
  const name = j.uid("template");

  await j.step(1, "Projects › Project templates", async () => {
    await j.nav("Projects");
    await main.getByRole("link", { name: "Project templates" }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Project templates" })).toBeVisible();
  });

  await j.step(2, `Create template "${name}": nama dan task 1 (hari 0) + checklist`, async () => {
    await main.getByRole("link", { name: "Create template" }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Create template" })).toBeVisible();
    await main.getByRole("textbox", { name: /^Template name/ }).fill(name);
    await main.getByRole("button", { name: "Add task" }).click();
    const t1 = main.getByRole("group", { name: "Task 1" });
    await t1.getByRole("textbox", { name: /^Title/ }).fill("JRN persiapan");
    await t1.getByRole("textbox", { name: /^Start day/ }).fill("0");
    await t1.getByRole("textbox", { name: /^Due day/ }).fill("0");
    await t1.getByRole("button", { name: "Add checklist item" }).click();
    const item = t1.getByRole("group", { name: /^Checklist/ }).getByRole("textbox").last();
    await item.fill("JRN cek perlengkapan");
  });

  await j.step(3, "Task 2 mulai dan jatuh tempo hari ke-5", async () => {
    await main.getByRole("button", { name: "Add task" }).last().click();
    const t2 = main.getByRole("group", { name: "Task 2" });
    await t2.getByRole("textbox", { name: /^Title/ }).fill("JRN pelaksanaan");
    await t2.getByRole("textbox", { name: /^Start day/ }).fill("5");
    await t2.getByRole("textbox", { name: /^Due day/ }).fill("5");
    await expect(main.getByText(/2 of 100 tasks · Ends on day 5/)).toBeVisible();
  });

  await j.step(4, "Simpan (Create template)", async () => {
    await main.getByRole("button", { name: "Create template" }).click();
    await expect(main.getByRole("heading", { level: 1, name })).toBeVisible();
  });

  const checkDetail = async () => {
    await expect(main.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(main.getByText("Ends on day 5")).toBeVisible();
    const tasks = main.getByRole("region", { name: "Tasks (2)" }).getByRole("listitem");
    await expect(tasks.filter({ hasText: "JRN persiapan" })).toContainText("Day 0");
    await expect(tasks.filter({ hasText: "JRN pelaksanaan" })).toContainText("Day 5");
    await tasks.filter({ hasText: "JRN persiapan" }).getByText("1 checklist item").click();
    await expect(tasks.getByText("JRN cek perlengkapan")).toBeVisible();
  };

  await j.step(5, "Template tampil di daftar, buka detailnya", async () => {
    await main.getByRole("link", { name: "Project templates" }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: "Project templates" })).toBeVisible();
    await main.getByRole("searchbox", { name: "Search" }).fill(name);
    const row = main.getByRole("row", { name: new RegExp(`^${name}`) });
    await expect(row).toBeVisible();
    await expect(row.getByRole("cell").nth(1)).toHaveText("2");
    await row.getByRole("link", { name }).click();
    await checkDetail();
  });

  await j.step(6, "Muat ulang: detail tetap", async () => {
    await j.reload();
    await checkDetail();
  });
});
