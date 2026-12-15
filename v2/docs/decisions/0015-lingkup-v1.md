# 0015. Lingkup v1

Status: Diterima

## Konteks

Palemo v2 dibangun dari journey tiap role (lihat [0006](0006-penulisan-ulang-tanpa-migrasi.md)).
Fitur yang tidak dibutuhkan journey menambah biaya tanpa manfaat.

## Keputusan

V1 hanya memuat fitur yang dibutuhkan journey. Fitur berikut ditunda:

- automation;
- SOP engine;
- marketplace;
- AI assistant;
- integrasi GitHub;
- webhook keluar;
- API client eksternal;
- simulasi;
- laporan PDF bulanan.

## Konsekuensi

- Fitur yang ditunda diputuskan ulang setelah v2 dipakai.
- Fitur baru harus punya baris di [peta layar per journey](../plans/web-screen-map.md) sebelum
  dibangun.
