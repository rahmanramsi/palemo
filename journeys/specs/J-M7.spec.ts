import { expect, test } from "../lib/journey";
import { addKpi, createObjective, expectObjectiveOpen, openGoals, startInDivision, toast } from "../lib/division";
import { definitionOf } from "../lib/facts";
import { pickPeople } from "../lib/people";
import { openEntry, openMyKpis, saveEntries } from "../lib/my-kpis";
import { personRow, readScore, readSetPreview, scoreKpiRow, type ScoreNumbers } from "../lib/scores";
import { openDivisionPerformance as openPerformanceOf } from "../lib/overview";

const DIVISION = "Operations";
const PERSON = "Dev Staff";
const MEMBER_WITHOUT_KPI = "W2 Smoke Staff";
const SET_BY_MANAGER = /^Dev Manager\b.*\d{1,2}:\d{2}\s?[AP]M$/;

test("J-M7 Menetapkan nilai akhir seseorang dari realisasi sampai terkunci", async ({ j, page }) => {
  const main = page.getByRole("main");
  test.skip(new Date().getMonth() !== 11, "Nilai baru bisa ditetapkan mulai 1 Desember");
  const objective = j.uid("objective M7");
  const kpi = `${objective} · KPI`;
  const note = "JRN realisasi sudah dicocokkan";
  const unlockReason = "JRN nilai perlu ditinjau";
  const adjustReason = "JRN membantu proyek divisi lain";
  const button = (name: string) => main.getByRole("button", { name, exact: true });
  let shown: ScoreNumbers;
  let locked: ScoreNumbers;

  await j.login("supervisor");

  await j.step(1, `Supervisor membuat objective JRN dan KPI bulanan dengan PIC ${PERSON}`, async () => {
    await openGoals(j);
    await createObjective(page, "Layanan andal", objective);
    await addKpi(page, objective);
    await main.getByRole("textbox", { name: /^KPI name/ }).fill(kpi);
    await main.getByRole("textbox", { name: "Unit" }).fill("%");
    await main.getByRole("textbox", { name: "Starting value" }).fill("0");
    await main.getByRole("textbox", { name: "Target" }).fill("100");
    await pickPeople(j, main, "PIC", [PERSON]);
    await main.getByRole("button", { name: "Add KPI", exact: true }).click();
    await expectObjectiveOpen(page, objective);
    await j.account("Sign out");
  });

  await j.login("staff");

  await j.step(2, `${PERSON} mengisi realisasi 80, lalu melihat nilai yang belum ditetapkan, tanpa aksi untuk nilai sendiri`, async () => {
    await openMyKpis(j);
    await (await openEntry(page, kpi)).input.fill("80");
    await saveEntries(page, 1);
    await openOwnScore();
    await expect(main.getByText("Not set", { exact: true })).toBeVisible();
    await expect(scoreKpiRow(page, kpi)).toContainText("80%");
    shown = await readScore(page);
    expect(Math.abs(shown.kpi + shown.projects - shown.final), "nilai akhir = KPI + proyek").toBeLessThan(0.15);
    await expectNoActions();
    await j.account("Sign out");
  });

  await j.login("supervisor");

  await j.step(3, `Supervisor membuka nilai anggota tanpa KPI, lalu memeriksa ${PERSON} dan memberi catatan`, async () => {
    await openPerson(MEMBER_WITHOUT_KPI);
    await expect(button("Mark as checked")).toBeVisible();
    await expect(button("Set score")).toHaveCount(0);
    await openPerson();
    await button("Mark as checked").click();
    const dialog = overlay(`Mark ${PERSON} as checked`);
    await dialog.getByRole("textbox", { name: "Note" }).fill(note);
    await dialog.getByRole("button", { name: "Mark as checked" }).click();
    await expect(dialog).toBeHidden();
    await expect(main.getByText(note, { exact: true })).toBeVisible();
    await expect(button("Set score")).toHaveCount(0);
    await j.account("Sign out");
  });

  await j.login("manager");

  await j.step(4, "Manager membuka orang itu dari Kinerja divisi, melihat catatan, lalu menetapkan nilai", async () => {
    await startInDivision(j, DIVISION);
    await openPerson();
    await expect(main.getByText(note, { exact: true })).toBeVisible();
    expect(await readScore(page), "angka yang sama dengan yang dilihat orangnya").toEqual(shown);
    await button("Set score").click();
    const dialog = overlay(`Set the score of ${PERSON}`);
    locked = await readSetPreview(dialog);
    expect(locked.projects, "poin proyek sama dengan yang tampil").toBe(shown.projects);
    expect(Math.abs(locked.kpi + locked.projects - locked.final), "nilai dihitung = KPI + proyek").toBeLessThan(0.15);
    expect(locked.final, "KPI tanpa realisasi dan periode kosong bernilai 0, jadi nilai tidak naik").toBeLessThanOrEqual(shown.final);
    const unfilled = dialog.getByText("KPIs without an actual, counted as 0%", { exact: true });
    const emptyPeriods = dialog.getByText("Periods not filled, counted as 0%", { exact: true });
    if (locked.final < shown.final) await expect(unfilled.or(emptyPeriods).first()).toBeVisible();
    else await expect(unfilled).toHaveCount(0);
    await dialog.getByRole("button", { name: "Set score" }).click();
    await expect(dialog).toBeHidden();
    await expect(toast(page, "Final score set")).toBeVisible();
    await expect(definitionOf(main, "Set")).toHaveText(SET_BY_MANAGER);
    await expect(button("Set score")).toHaveCount(0);
  });

  await j.step(5, "Muat ulang: nilai tetap terkunci; daftar People menampilkan nilai dan tanggalnya", async () => {
    await j.reload();
    await expect(definitionOf(main, "Set")).toHaveText(SET_BY_MANAGER);
    expect(await readScore(page), "nilai terkunci = nilai di dialog").toEqual(locked);
    await main.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Performance", exact: true }).click();
    await openDivisionPerformance();
    await expect(personRow(page, PERSON)).toContainText(`${locked.final}%`);
    await expect(personRow(page, PERSON)).toContainText(/Set [A-Z][a-z]{2} \d/);
    await openPerson();
  });

  await j.step(6, "Manager membuka kunci dengan alasan, lalu menyesuaikan nilai dengan alasan", async () => {
    await button("Unlock score").click();
    const unlock = overlay(`Unlock the score of ${PERSON}`);
    await unlock.getByRole("textbox", { name: /^Reason/ }).fill(unlockReason);
    await unlock.getByRole("button", { name: "Unlock score" }).click();
    await expect(unlock).toBeHidden();
    await expect(main.getByText("Not set", { exact: true })).toBeVisible();
    await button("Adjust score").click();
    const adjust = overlay(`Adjust the score of ${PERSON}`);
    await adjust.getByRole("textbox", { name: /^Final score/ }).fill("91.5");
    await adjust.getByRole("textbox", { name: /^Reason/ }).fill(adjustReason);
    await adjust.getByRole("button", { name: "Set score" }).click();
    await expect(adjust).toBeHidden();
    await expect(definitionOf(main, "Set")).toHaveText(SET_BY_MANAGER);
    expect((await readScore(page)).final).toBe(91.5);
    await expect(main.getByText(adjustReason, { exact: true })).toBeVisible();
    await j.account("Sign out");
  });

  await j.login("staff");

  await j.step(7, `${PERSON} melihat nilai yang ditetapkan, tanggal, dan alasannya, serta catatan supervisor tentang dirinya`, async () => {
    await openOwnScore();
    await expect(definitionOf(main, "Set")).toHaveText(SET_BY_MANAGER);
    expect((await readScore(page)).final).toBe(91.5);
    await expect(main.getByText(adjustReason, { exact: true })).toBeVisible();
    const check = main.getByRole("region", { name: "Supervisor check" }).getByRole("listitem").filter({ hasText: note });
    await expect(check).toContainText(DIVISION);
    await expect(check).toContainText("Dev Supervisor");
    await expectNoActions();
  });

  function overlay(name: string) {
    return page.getByRole("dialog", { name }).or(page.getByRole("alertdialog", { name }));
  }

  async function openOwnScore() {
    await openMyKpis(j);
    await main.getByRole("link", { name: "Score details", exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: PERSON })).toBeVisible();
  }

  async function openDivisionPerformance() {
    const divisionHeading = main.getByRole("heading", { level: 1, name: `${DIVISION} performance` });
    if (await divisionHeading.isVisible()) return;
    const listHeading = main.getByRole("heading", { level: 1, name: "Performance", exact: true });
    if (!(await listHeading.isVisible())) await j.nav("Performance");
    await openPerformanceOf(page, DIVISION);
    await expect(divisionHeading).toBeVisible();
  }

  async function openPerson(name = PERSON) {
    await openDivisionPerformance();
    await personRow(page, name).getByRole("link", { name, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name })).toBeVisible();
  }

  async function expectNoActions() {
    for (const name of ["Set score", "Adjust score", "Unlock score", "Mark as checked"]) await expect(button(name)).toHaveCount(0);
  }
});
