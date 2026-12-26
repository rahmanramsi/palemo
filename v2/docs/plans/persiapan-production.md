# Rencana persiapan production

Rencana ini memuat pekerjaan sebelum Palemo v2 dipakai sungguhan. Cara memasang binernya ada di
[Deploy biner tunggal](../how-to/deploy-single-binary.md).

## Keputusan pemilik, 2026-12-26

- Palemo dipasang di **server milik sendiri** lewat **Dokploy**, dengan **Docker Compose yang sederhana**. Domain,
  HTTPS, dan Traefik diatur di Dokploy, jadi tidak ada web server di file Compose.
- Dipakai oleh **satu organisasi** dulu.
- Divisi pertama untuk uji coba: **OJT**.

## Belum diketahui

- Apakah Ecopa siap menerima aplikasi baru. Login production hanya lewat Ecopa, jadi ini menentukan jadwal. Bila
  belum siap, cara masuk lain harus diputuskan pemilik lebih dulu.
- Nama domain dan tempat cadangan.
- Apakah lampiran perlu dipindai virus (ClamAV, opsional).

## Tahap

1. **Versi rilis**: nilai akhir per orang selesai, semua journey lolos, lalu fitur baru ditahan sampai rilis.
2. **Database**: buang fungsi login dev dari rantai migrasi, dukung `CREATE INDEX CONCURRENTLY`, lalu gabungkan
   migrasi ([Evaluasi akhir](../log/evaluation.md#wajib-sebelum-deploy-pertama)).
3. **Keamanan dan beban**: isolasi tenant, hak akses tiap role, nilai akhir, celah library, dan uji beban.
4. **Staging**: satu file Docker Compose berisi Palemo (API, web, dan editor dokumen), PostgreSQL, dan object storage.
   Rahasia diisi di Dokploy. `TRUSTED_PROXY_CIDRS` memuat jaringan Traefik. Memori aplikasi minimal 1,5 GB. Image berisi editor privat,
   jadi tidak boleh dikirim ke registry publik.
5. **Ecopa staging**: registrasi, login, logout, pengguna baru, dan pengguna nonaktif
   ([kebutuhan dari Ecopa](../../api/ECOPA.md#18-yang-dibutuhkan-dari-pihak-ecopa-untuk-go-live)).
6. **Cadangan**: database dan file dicadangkan otomatis ke luar server, dan pemulihannya pernah dicoba.
7. **Operasional**: peringatan, panduan rilis dan kembali ke versi lama, retensi data, dan prosedur kebocoran data.
8. **Perangkat sungguhan**: iPhone, Android, dan tablet.
9. **Uji coba OJT**: impor KPI 2027 dari Excel, dipakai untuk pekerjaan sehari-hari.
10. **Rilis bertahap** ke divisi lain, tanpa data demo atau data percobaan.
