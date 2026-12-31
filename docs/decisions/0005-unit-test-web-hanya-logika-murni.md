# 0005. Unit test web hanya untuk logika murni

Status: Diterima

## Konteks

Aplikasi web punya banyak layar dengan state async, overlay, dan tata letak responsif. Unit test
komponen untuk layar seperti itu mahal dirawat dan tidak membuktikan bahwa user bisa menyelesaikan
tugasnya. Journey Playwright sudah menjalankan aplikasi uji yang sama dari beranda tiap Role.

## Keputusan

Unit test di `apps/web/tests/` (`bun run test`, runner bawaan Bun) hanya menguji logika murni, mis.
formatter waktu relatif `src/shared/lib/relative-age.ts`. Kualitas layar dijaga dengan checklist
review manual di [Checklist review](../design/review-checklist.md) dan journey yang direkam. Perilaku komponen yang rawan
regresi diuji sebagai uji regresi di suite journeys, mis. menu baris yang tetap terbuka saat daftar
dimuat ulang.

## Konsekuensi

- Logika yang bisa diuji tanpa DOM sebaiknya dipisah ke modul murni agar bisa diuji unit.
- Regresi komponen baru terdeteksi saat journey atau uji regresi dijalankan, bukan saat
  `bun run test`.
- Perubahan layar wajib melewati checklist review dan journey yang relevan.
