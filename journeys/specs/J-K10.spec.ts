import { expect, test } from "../lib/journey";
import { expectPanel } from "../lib/division";
import { ensureActualToFill, noteAndEvidence, openEntry, openKpi, openMyKpis, saveEntries } from "../lib/my-kpis";
import { cameraPhotoFile, chooseFiles, pdfFile } from "../lib/files";

test("J-K10 PIC melampirkan bukti hasil saat mengisi realisasi KPI", async ({ j, page }) => {
  await j.login("staff", { as: "PIC KPI (Staff)" });
  const kpi = "Inspeksi keselamatan dilakukan";
  const main = page.getByRole("main");
  const evidence = main.locator('section[data-slot="checkin-evidence"]');
  const link = `https://example.test/${j.uid("laporan-k10").toLowerCase().replace(/[^a-z0-9-]+/g, "-")}`;
  const file = "Berita acara inspeksi.pdf";
  const photoName = "Foto inspeksi lapangan.jpg";

  await j.step(1, `Dari beranda buka My KPIs, isi "${kpi}" dan buka Note and evidence`, async () => {
    await openMyKpis(j);
    await ensureActualToFill(page, kpi);
    const entry = await openEntry(page, kpi);
    await entry.input.fill("4");
    await noteAndEvidence(page, kpi, entry.period).click();
    await expect(evidence.getByText("Evidence", { exact: true }).first()).toBeVisible();
  });

  await j.step(2, "Evidence › Add link: isi tautan laporan", async () => {
    await evidence.getByRole("button", { name: "Add link" }).click();
    const form = evidence.locator('[data-slot="evidence-link-form"]');
    await form.getByRole("textbox", { name: "Link" }).fill(link);
    await form.getByRole("textbox", { name: "Label (optional)" }).fill("Laporan inspeksi");
    await form.getByRole("button", { name: "Add link" }).click();
    await expect(form).toBeHidden();
    await expect(evidence.getByText("Laporan inspeksi")).toBeVisible();
  });

  await j.step(3, `Evidence › Add file: pilih "${file}"`, async () => {
    await chooseFiles(page, evidence.getByRole("button", { name: "Add file" }), [pdfFile(file)]);
    await expect(evidence.getByText(file)).toBeVisible();
  });

  await j.step(4, "Evidence › Add file: foto kamera 4032×3024 sekitar 5 MB", async () => {
    const photo = cameraPhotoFile(photoName);
    expect(photo.buffer.length).toBeGreaterThan(4_500_000);
    await chooseFiles(page, evidence.getByRole("button", { name: "Add file" }), [photo]);
    await expect(evidence.getByText(photoName)).toBeVisible({ timeout: 60_000 });
  });

  await j.step(5, "Save 1 actual", async () => {
    await saveEntries(page, 1);
  });

  await j.step(6, "Buka KPI › riwayat periode › 3 evidence items: tautan, berkas, dan foto", async () => {
    const panel = await openKpi(page, kpi);
    const toggle = panel.getByRole("button", { name: "3 evidence items" }).filter({ visible: true }).first();
    await toggle.scrollIntoViewIfNeeded();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = panel.locator('ul[data-slot="period-evidence-list"]').filter({ visible: true }).first();
    await expect(list.getByRole("listitem")).toHaveCount(3);
    await expect(list.getByRole("link", { name: /Laporan inspeksi/ })).toHaveAttribute("href", link);
    await expect(list.getByRole("link", { name: `Download ${file}` })).toBeVisible();
    await expect(list.getByRole("link", { name: `Download ${photoName}` })).toBeVisible();
  });

  await j.step(7, "Muat ulang: bukti tetap ada", async () => {
    await j.reload();
    const toggle = (await expectPanel(page, kpi)).getByRole("button", { name: "3 evidence items" }).filter({ visible: true }).first();
    await expect(toggle).toBeVisible();
  });
});
