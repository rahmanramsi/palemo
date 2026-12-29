# 0006. Palemo v2 adalah penulisan ulang tanpa migrasi

Status: Diterima. Letak kode diganti oleh [0079](0079-aplikasi-di-root-repo.md)

## Konteks

Cara kerja aplikasi Palemo lama (Laravel, di root repo) tidak sesuai dengan kebutuhan: struktur kode,
otorisasi, sesi, dan fitur yang tidak memenuhi journey tiap role. Memperbaikinya sambil menjaga
kompatibilitas akan membawa masalah yang sama ke aplikasi baru.

## Keputusan

- Palemo v2 ditulis ulang dari nol. Tidak ada migrasi data, tidak ada pemakaian ulang kode, skema
  database, atau kontrak API, dan tidak ada kewajiban kompatibilitas dengan perilaku lama.
- Aplikasi lama hanya menjadi referensi tentang hal yang tidak boleh diulang.
- Aplikasi web juga ditulis ulang: tidak ada kode, komponen, CSS, atau struktur layar yang dibawa dari
  `apps/web/` lama. Pengecualiannya gaya visual, lihat
  [0026](0026-tailwind-shadcn-dan-gaya-aplikasi-lama.md).
- Layar dan endpoint diturunkan dari journey tiap role, bukan dari daftar fitur lama. Fitur yang tidak
  melayani journey tidak dibangun.
- Database v2 adalah PostgreSQL 18 (`uuidv7()` bawaan) dengan database terpisah `palemo_v2` dan
  skema yang dirancang dari nol.

## Konsekuensi

- Aturan di `specs/05-security-performance-standards.md` tetap berlaku penuh untuk v2: isolasi
  tenant, otorisasi di backend, audit, idempotensi, batas input, dan pagination.
