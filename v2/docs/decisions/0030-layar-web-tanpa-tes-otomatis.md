# 0030. Layar web tanpa tes otomatis

Status: Diterima, diperluas oleh [0005](0005-unit-test-web-hanya-logika-murni.md)

## Konteks

Proyek bergerak dengan pendekatan lean startup. Tes komponen dan tes end-to-end di dalam aplikasi web
mahal dirawat selama layar masih sering berubah.

## Keputusan

- Aplikasi web tidak punya tes layar. Penggantinya:
  - tipe sebagai tes: klien Orval dan TypeScript strict membuat build gagal bila kontrak API berubah;
  - URL preview per branch untuk mencoba journey secara manual;
  - komponen shadcn/ui untuk aksesibilitas dasar;
  - laporan error browser ke API (`POST /api/v1/client-errors` dengan `request_id`);
  - event journey sederhana untuk build–measure–learn.
- Penjaga minimum yang selalu berjalan:
  - `typecheck` (tsc 7);
  - lint minimal: `eslint-plugin-react-hooks` 7 (aturan hooks dan React Compiler) dan larangan
    `dangerouslySetInnerHTML` di luar `SafeMarkdown`;
  - `build`. Ukuran bundle dibaca dari output build.
- Prettier dipakai untuk format.
- Journey yang diubah dicoba di ponsel dan desktop, dalam English dan Indonesia, dengan tema terang
  dan gelap.
- Komponen buatan sendiri dicek dengan keyboard secara manual.

Alternatif: Vitest, MSW, Playwright, dan axe; lint penuh bertipe.

## Konsekuensi

- Lint minimal mencegah React Compiler diam-diam melewati komponen yang melanggar aturan.
- Unit test untuk logika murni diizinkan oleh [0005](0005-unit-test-web-hanya-logika-murni.md).
- Journey Playwright di `journeys/` menguji alur user dari luar aplikasi.
