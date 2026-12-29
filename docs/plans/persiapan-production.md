# Rencana persiapan production

Rencana ini memuat pekerjaan sebelum Palemo dipakai sungguhan. Cara memasangnya ada di
[Deploy dengan Dokploy](../how-to/deploy-dokploy.md).

## Lingkup

- Server sendiri dengan **Dokploy** dan **Docker Compose**. Domain, HTTPS, dan Traefik diatur di Dokploy.
- Satu organisasi, dengan satu divisi untuk uji coba.
- Login hanya lewat Ecopa, jadi kesiapan Ecopa menentukan jadwal.

## Tahap

1. **Versi rilis**: semua journey lolos, lalu fitur baru ditahan sampai rilis.
2. **Database**: pindahkan fungsi login dev (`SECURITY DEFINER`, migrasi `000006`) ke luar rantai migrasi, dukung
   `CREATE INDEX CONCURRENTLY`, lalu gabungkan migrasi.
3. **Keamanan dan beban**: isolasi tenant, hak akses tiap role, nilai akhir, celah library, dan uji beban.
4. **Staging**: server, domain, token baca untuk repo editor, deploy pertama di Dokploy, dan percobaan pulih dari
   cadangan.
5. **Ecopa staging**: registrasi, login, logout, pengguna baru, dan pengguna nonaktif
   ([kebutuhan dari Ecopa](../../apps/api/ECOPA.md#18-yang-dibutuhkan-dari-pihak-ecopa-untuk-go-live)).
6. **Cadangan**: database dan file dicadangkan otomatis ke luar server, dan pemulihannya pernah dicoba.
7. **Operasional**: peringatan, panduan rilis dan kembali ke versi lama, retensi data, dan prosedur kebocoran data.
8. **Perangkat sungguhan**: iPhone, Android, tablet, dan pembaca layar.
9. **Uji coba satu divisi**: impor KPI dari Excel, dipakai untuk pekerjaan sehari-hari.
10. **Rilis bertahap** ke divisi lain, tanpa data demo atau data percobaan.

Pemindaian virus lampiran (ClamAV) opsional.
