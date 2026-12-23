import { expect, test } from "../lib/journey";

test("J-A8 Mengatur integrasi Ecopa sebagai pemilik platform", async ({ j, page }) => {
  const fakeToken = `JRN-fake-token-${j.uid().replace(/\W+/g, "")}`;
  const main = page.getByRole("main");
  const statusCard = main.getByRole("region", { name: "Status" });
  const tokenCard = main.getByRole("region", { name: "API token" });
  const ecopaNav = () => page.getByRole("navigation", { name: "Ecopa integration" });
  const tokenFlag = () => tokenCard.getByRole("definition").first();
  let tokenSaved = false;

  await j.login("platform");

  await j.step(1, "Organization › Installation › Ecopa integration: status integrasi tampil", async () => {
    await j.nav("Ecopa integration");
    await expect(main.getByRole("heading", { level: 1, name: "Ecopa integration" })).toBeVisible();
    await expect(ecopaNav().getByRole("link", { name: "Configuration" })).toHaveAttribute("aria-current", "page");
    await expect(statusCard).toContainText(/Integration\s*(On|Off)/);
    await expect(statusCard).toContainText(/Registration/);
    await expect(statusCard).toContainText(/Webhook URL/);
    await expect(tokenFlag()).toHaveText(/^(Set|Not set)$/);
  });

  await j.step(2, "Hapus token lama bila ada, sehingga token mulai dari Not set", async () => {
    if ((await tokenFlag().textContent())?.trim() === "Set") {
      await main.getByRole("button", { name: "Delete API token" }).click();
      const dlg = page.getByRole("alertdialog", { name: "Delete the Ecopa API token?" });
      await dlg.getByRole("button", { name: "Delete API token" }).click();
      await expect(dlg).toBeHidden();
    }
    await expect(tokenFlag()).toHaveText("Not set");
  });

  try {
    await j.step(3, "API token › Edit: simpan token uji JRN; nilainya tidak ditampilkan lagi", async () => {
      await tokenCard.getByRole("button", { name: "Edit API token" }).click();
      await tokenCard.getByLabel(/^API token/).fill(fakeToken);
      await tokenCard.getByRole("button", { name: "Save token" }).click();
      await expect(page.getByText("API token saved. It can’t be shown again.")).toBeVisible();
      tokenSaved = true;
      await expect(tokenFlag()).toHaveText("Set");
      await expect(main).not.toContainText(fakeToken);
    });

    await j.step(4, "Muat ulang: token tetap Set; Account sync menampilkan jadwal dan tombol sinkronisasi", async () => {
      await j.reload();
      await expect(tokenFlag()).toHaveText("Set");
      await expect(main).not.toContainText(fakeToken);
      await ecopaNav().getByRole("link", { name: "Account sync" }).click();
      await expect(ecopaNav().getByRole("link", { name: "Account sync" })).toHaveAttribute("aria-current", "page");
      await expect(main.getByRole("button", { name: "Sync accounts now" })).toBeVisible();
      await expect(main.getByRole("button", { name: "Sync accounts now" })).not.toHaveAttribute("aria-disabled", "true");
      await expect(main.getByText("Daily")).toBeVisible();
      await expect(main.getByRole("button", { name: "Why sync is unavailable" })).toHaveCount(0);
    });
  } finally {
    if (tokenSaved) {
      await j.step(5, "Configuration › Delete API token: kembalikan ke Not set; muat ulang", async () => {
        await ecopaNav().getByRole("link", { name: "Configuration" }).click();
        await main.getByRole("button", { name: "Delete API token" }).click();
        const dlg = page.getByRole("alertdialog", { name: "Delete the Ecopa API token?" });
        await expect(dlg.getByText("Account sync with Ecopa stops until a new token is saved; sign-in with Ecopa keeps working.")).toBeVisible();
        await dlg.getByRole("button", { name: "Delete API token" }).click();
        await expect(dlg).toBeHidden();
        await j.reload();
        await expect(tokenFlag()).toHaveText("Not set");
      });
    }
  }
});
