# 0028. Dua bahasa dengan Lingui

Status: Diterima

## Konteks

User Palemo memakai Bahasa Inggris dan Bahasa Indonesia. Menambah bahasa setelah layar dibangun lebih
mahal daripada sejak awal.

## Keputusan

- Web mendukung dua bahasa sejak awal: English (bawaan) dan Indonesia.
- Terjemahan memakai Lingui 6 (ICU, macro saat build; Babel sudah dipakai untuk React Compiler).
- Pilihan bahasa disimpan per user di server (`/me`). Bila belum ada, web memakai `Accept-Language`,
  lalu English.
- Tanggal dan angka diformat lewat `Intl` sesuai locale.
- Teks dari API (nama, konten) tidak diterjemahkan. Kode error API dipetakan ke pesan terjemahan di web.

Alternatif: react-i18next.

## Konsekuensi

- Runtime kecil, pesan type-safe, dan plural ICU.
- Aturan penulisan dan format ada di [Penulisan UI](../design/ui-writing.md).
