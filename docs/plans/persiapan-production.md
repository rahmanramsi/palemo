# Rencana persiapan production

Rencana ini memuat pekerjaan sebelum Palemo dipakai sungguhan. Cara memasangnya ada di
[Deploy dengan Dokploy](../how-to/deploy-dokploy.md).

## Lingkup

- Server sendiri dengan **Dokploy** dan **Docker Compose**. Domain, HTTPS, dan Traefik diatur di Dokploy.
- Satu organisasi, dengan satu divisi untuk uji coba.
- Login hanya lewat Ecopa, jadi kesiapan Ecopa menentukan jadwal.

## Tahap

1. **Versi rilis**: semua journey, `make check`, dan `make check-image` lolos, lalu fitur baru ditahan sampai rilis.
2. **Database** (selesai): satu baseline ([0095](../decisions/0095-baseline-migrasi.md)), login dev di luar migrasi
   ([0096](../decisions/0096-login-dev-di-luar-migrasi.md)), aturan migrasi di production
   ([0097](../decisions/0097-aturan-migrasi-production.md)), dan data journey dari seed
   ([0098](../decisions/0098-data-journey-dari-baseline-dan-seed.md)).
3. **Keamanan dan beban**: isolasi tenant, hak akses tiap role, nilai akhir, celah library, dan uji beban. Pagar otomatisnya
   sudah ada ([model ancaman](../explanation/threat-model.md), [pagar](../reference/checks.md),
   [uji beban](../reference/load-tests.md)). Tahap ini selesai setelah semua skenario beban memenuhi
   [batas lulus](../reference/load-tests.md#batas-lulus) pada ukuran penuh.
4. **Staging**: server, domain, deploy pertama di Dokploy, dan percobaan pulih dari cadangan.
5. **Ecopa staging**: registrasi, login, logout, pengguna baru, dan pengguna nonaktif
   ([kebutuhan dari Ecopa](../../apps/api/ECOPA.md#18-yang-dibutuhkan-dari-pihak-ecopa-untuk-go-live)).
6. **Cadangan**: database dan file dicadangkan otomatis ke luar server, dan pemulihannya pernah dicoba.
7. **Operasional**: peringatan, panduan rilis dan kembali ke versi lama, retensi data, dan prosedur kebocoran data.
8. **Perangkat sungguhan**: iPhone, Android, tablet, dan pembaca layar.
9. **Uji coba satu divisi**: impor KPI dari Excel, dipakai untuk pekerjaan sehari-hari.
10. **Rilis bertahap** ke divisi lain, tanpa data demo atau data percobaan.

Pemindaian virus lampiran (ClamAV) opsional.
