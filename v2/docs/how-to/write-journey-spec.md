# Tulis spec journey

Panduan menulis spec Playwright untuk satu journey di `v2/journeys/specs/`, beserta uji regresi komponen.
Katalog journey dan kriteria berhasilnya ada di [User journey](../journeys/README.md). Cara menjalankan spec
ada di [README journeys](../../journeys/README.md).

## Buat file spec

Buat satu file per journey: `specs/ID.spec.ts`, dengan `ID` adalah id journey di katalog. Contoh lengkap
ada di [`specs/J-N2.spec.ts`](../../journeys/specs/J-N2.spec.ts).

```ts
import { expect, test } from "../lib/journey";

// Judul wajib diawali id journey; sisanya menjadi slug video dan judul di galeri.
// Tambahkan { tag: "@mobile" } bila katalog journey menulis "Ponsel (360×780): ya".
test("J-S4 Mengerjakan sub-tugas", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff"); // "/" → "Sign in as…" → Staff (direkam sebagai langkah "masuk")
  const name = j.uid("subtugas"); // "JRN subtugas 1214-1530xx", unik per run

  await j.step(1, "Buat task lepas JRN", async () => {
    await page.getByRole("button", { name: "Create task" }).click();
    // …
  });
  await j.step(2, "Centang item, muat ulang", async () => {
    // …
    await j.reload(); // hanya bila journey memeriksa penyimpanan
    await expect(page.getByRole("checkbox", { name: "JRN item 1" })).toBeChecked();
  });
});
```

## API objek `j`

Objek `j` disediakan oleh `lib/journey.ts`:

| Anggota | Fungsi |
|---|---|
| `j.login(role, { as?, email? })` | Masuk sebagai `"staff"`, `"supervisor"`, `"manager"`, `"admin"`, atau `"platform"` (Platform owner). Membuka `/` (dilewati bila sudah di halaman masuk), memilih **Sign in as… › Palemo Dev › role**, lalu menunggu `<h1>` beranda. Dengan `email`, formulir dev **Other email** dipakai untuk masuk sebagai user aktif mana pun, mis. user yang dibuat journey; `role` lalu hanya menentukan kelompok akun di laporan. `as` mengganti label role di caption, mis. `"PIC KPI (Staff)"`. Panggil lagi setelah `j.account("Sign out")` untuk journey lintas role. |
| `j.step(n, text, fn)` | Menampilkan caption `ID · role — langkah n: text`, menjalankan `fn`, menyimpan screenshot `NN-slug.png`, dan mencatat waktu mulai dan selesai. Caption tampil minimal `STEP_MIN_MS`. Letakkan assertion keberhasilan di dalam langkah agar kegagalan menunjuk langkah yang tepat. |
| `j.nav(label)` | Membuka item navigasi shell berdasarkan label: tautan di rail (nav **Main**), panel **Work** (Inbox, Tasks, Projects), atau panel ruang **Organization**/**Organisasi** di desktop; di ponsel tautan yang sama di laci **Navigation**, dibuka lewat tombol **Open navigation** di bar halaman. Bila label hanya ada di panel **Work** atau panel ruang **Organization**, `j.nav` lebih dulu membuka hub **Tasks** atau **Organization** di rail. String dicocokkan sebagai frasa utuh di dalam nama tautan (`"Review queue"` cocok dengan "Review queue, 4 waiting"); RegExp dipakai apa adanya. |
| `j.account(item)` | Membuka item menu akun di rail (tombol "…, account menu for ‹nama›"); di ponsel menu akun ada di rail dalam laci **Navigation**. Contoh: `"My settings"`, `"Sign out"`; untuk admin: `"Pengaturan saya"`, `"Keluar"`. |
| `j.reload()` | `page.reload()` lalu menunggu aplikasi tenang; overlay tetap ada. |
| `j.settle(ms?)` | Menunggu jaringan idle (maks 8 detik) ditambah jeda singkat. Pakai setelah aksi yang memuat menu atau dialog secara lazy. |
| `j.uid(label?)` | Membuat nama record `"JRN LABEL MMDD-HHmmss"`. |
| `j.isMobile`, `j.project`, `j.id`, `j.page` | Informasi konteks. |

Helper dokumen Knowledge ada di `lib/knowledge.ts`: `documentCanvas(page)` untuk kanvas editor,
`typeInDocument` untuk mengetik, `storedText(page)` untuk isi yang tersimpan di server, dan
`openedForEditing(page, title)` untuk draf. Helper yang sama bekerja di desktop dan ponsel.

`lib/journey.ts` juga mengekspor `either(a, b)`: locator pertama yang terlihat dari dua kandidat, mis.
label `en` dan `id`.

## Ikuti aturan spec

`scripts/lint-goto.sh` dan review menegakkan aturan berikut:

- Spec tidak memakai `page.goto` (hanya `j.login` yang membuka `/`), `page.evaluate`, trik `location`
  atau `history`, `request.*`, `fetch`, `newPage`, atau `route`.
- Navigasi memakai klik dan ketik dengan `getByRole`, `getByLabel`, atau `getByText`, mulai dari beranda
  role, seperti cara user menemukan tujuannya.
- Bila satu-satunya jalan butuh URL, kontrol tersembunyi, atau teks yang menyesatkan, biarkan langkah
  gagal dengan assertion yang jelas (mis. mengharapkan tautan yang akan dicari user). Catat kegagalan itu
  sebagai cacat aplikasi. Jangan melemahkan kriteria berhasil agar spec lulus.
- Kriteria berhasil dari katalog harus berupa hasil nyata: nilai atau teks tersimpan yang terlihat. Bila
  menyangkut penyimpanan, periksa setelah `j.reload()`.
- Data: divisi Operations (misi seed "Layanan andal" dan KPI-nya) dan record yang dibuat sendiri dengan
  awalan `JRN`. Business Development 2027 hanya dibaca atau dipratinjau; impor ke divisi itu tidak pernah
  dikonfirmasi.
- File diunggah lewat file chooser:

  ```ts
  const fc = page.waitForEvent("filechooser");
  await button.click();
  await (await fc).setFiles(path);
  ```

  Unduhan memakai `page.waitForEvent("download")`, lalu periksa `suggestedFilename()` dan ukuran file
  dari `await download.path()`.
- Field pilihan diisi seperti user: buka combobox, lalu pilih opsi. Jangan mengisi input tersembunyi.
- Setiap spec berdiri sendiri (urutan dan worker bebas) dan membuat datanya sendiri. Dalam mode pool,
  spec berbagi database hanya dengan spec lain di worker yang sama.
- Spec harus tahan terhadap penulis lain yang berjalan bersamaan dan terhadap run berulang:
  - Perbandingan angka yang bisa diubah journey lain (mis. badge dibanding isi daftar) dibungkus
    `expect(...).toPass()`.
  - Data milik journey lain yang sedang berjalan dilewati, mis. review berjudul `JRN`.
  - Hanya data yang dibuat spec itu sendiri yang diperiksa persis, mis. tab yang dibuka spec itu.
  - Data yang diubah spec dibuat oleh spec itu, agar run bisa diulang (mis. KPI kuartalan sendiri).

## Sesuaikan bahasa dan data akun

- Akun staff, supervisor, dan manager memakai bahasa browser. Uji berjalan dengan `en-US`, jadi UI
  berbahasa Inggris.
- `admin@palemo.test` menyimpan preferensi Bahasa Indonesia. Karena itu, spec admin memakai label
  Indonesia (Organisasi, User, Log audit, Lainnya, Menu akun).

## Tulis uji regresi komponen

Folder `regression/` berisi uji Playwright untuk perilaku komponen yang tidak bisa diamati dari journey,
mis. daftar yang dimuat ulang saat menu baris terbuka. Perbedaannya dengan spec journey:

- Uji regresi boleh memakai `page.route`, `page.clock`, dan `page.evaluate` untuk memicu kondisi itu.
- Uji regresi tidak merekam video dan tidak masuk galeri.
- Uji regresi berjalan pada aplikasi uji yang sama dengan `bun run test:regression`.

| Uji | Isi |
|---|---|
| `regression/D-27-user-row-menu.spec.ts` | Menu baris User tetap terbuka saat daftar difilter ulang (respons ditunda) dan saat daftar dimuat ulang di latar; item **Aktivitas** membuka Log audit terfilter ke user itu. |

## Periksa spec

Sebelum spec dianggap selesai, jalankan pemeriksaan berikut dari `v2/journeys`:

```sh
bash scripts/lint-goto.sh
npx tsc --noEmit -p .
```

Aturan kontribusi untuk perubahan journey ada di [panduan kontribusi](../../CONTRIBUTING.md).
