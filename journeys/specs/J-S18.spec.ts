import { expect, test } from "../lib/journey";
import { chooseMore, closeShellDrawer, createTaskOnBoard, expectMoreItem, pinnedLink, pinnedSection, TASK_NUMBER } from "../lib/new-work";
import { mainNav, shellRoot } from "../lib/shell";
import { backToBoard, expectTasksPage, findMyTask, openTaskDetail, openTasks } from "../lib/tasks";

test("J-S18 Menyematkan task dan project lalu membukanya dari Pinned", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff");
  const main = page.getByRole("main");
  const task = `${j.uid("pin task")} ${j.project}`;
  const project = `${j.uid("pin project")} ${j.project}`;
  let taskKey = "";

  await j.step(1, "Tasks: buat task, buka kartunya, More › Pin task", async () => {
    await expectTasksPage(page);
    await createTaskOnBoard(page, task);
    const card = await findMyTask(page, task);
    taskKey = (await card.getByText(TASK_NUMBER).first().innerText()).trim();
    const detail = await openTaskDetail(page, task);
    await chooseMore(detail, "Pin task");
    await expectMoreItem(detail, "Unpin task");
    await backToBoard(page, task);
    const pinned = await pinnedSection(j);
    await expect(pinnedLink(pinned, `${taskKey} ${task}`)).toBeVisible();
    await expect(pinnedLink(pinned, `${taskKey} ${task}`)).toHaveAccessibleName(`To do, ${taskKey} ${task}`);
    await closeShellDrawer(j);
  });

  await j.step(2, "Projects › Create project di bilah samping, lalu menu project More › Pin project", async () => {
    await j.nav("Create project");
    await expect(main.getByRole("heading", { level: 1, name: "Create project" })).toBeVisible();
    await main.getByRole("textbox", { name: /^Project name/ }).fill(project);
    await main.getByRole("textbox", { name: /^End date/ }).fill(usDate(addDays(new Date(), 30)));
    await main.getByRole("button", { name: "Create project" }).click();
    await expect(main.getByRole("heading", { level: 1, name: project })).toBeVisible();
    await chooseMore(main, "Pin project");
    await expectMoreItem(main, "Unpin project");
  });

  await j.step(3, "Pinned memuat task dan project, pin baru di bawah; tetap setelah muat ulang", async () => {
    await j.reload();
    const pinned = await pinnedSection(j);
    const taskLink = pinnedLink(pinned, `${taskKey} ${task}`);
    const projectLink = pinnedLink(pinned, project);
    await expect(taskLink).toBeVisible();
    await expect(projectLink).toBeVisible();
    const names = await pinned.getByRole("link").allInnerTexts();
    const taskAt = names.findIndex((n) => n.includes(task));
    const projectAt = names.findIndex((n) => n.includes(project));
    expect(projectAt, "pin baru masuk ke bawah").toBeGreaterThan(taskAt);
    await closeShellDrawer(j);
  });

  await j.step(4, "Buka task dari Pinned, lalu More › Unpin task di Detail task", async () => {
    const pinned = await pinnedSection(j);
    await pinnedLink(pinned, `${taskKey} ${task}`).click();
    await j.settle();
    await closeShellDrawer(j);
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    await expect(main.getByText(taskKey, { exact: true }).first()).toBeVisible();
    await chooseMore(main, "Unpin task");
    await expectMoreItem(main, "Pin task");
  });

  await j.step(5, "Buka project dari Pinned, lalu More › Unpin project di menu project", async () => {
    const pinned = await pinnedSection(j);
    await expect(pinnedLink(pinned, `${taskKey} ${task}`)).toHaveCount(0);
    await pinnedLink(pinned, project).click();
    await j.settle();
    await closeShellDrawer(j);
    await expect(main.getByRole("heading", { level: 1, name: project })).toBeVisible();
    await chooseMore(main, "Unpin project");
    await expectMoreItem(main, "Pin project");
  });

  await j.step(6, "Muat ulang di Tasks: task dan project tidak lagi di Pinned", async () => {
    await openTasks(j);
    await j.reload();
    await expectTasksPage(page);
    const root = await shellRoot(j);
    const pinned = root.getByRole("group", { name: "Pinned" });
    await expect(mainNav(root).getByRole("link", { name: "Tasks", exact: true })).toBeVisible();
    await expect(pinned.getByRole("link", { name: new RegExp(escapeRe(task)) })).toHaveCount(0);
    await expect(pinned.getByRole("link", { name: new RegExp(escapeRe(project)) })).toHaveCount(0);
    await closeShellDrawer(j);
  });
});

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function usDate(d: Date): string {
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}/${d.getFullYear()}`;
}
