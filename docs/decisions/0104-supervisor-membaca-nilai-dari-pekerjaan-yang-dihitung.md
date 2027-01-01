# 0104. Supervisor membaca nilai orang dari pekerjaan yang dihitung

Status: Diganti oleh [0109](0109-supervisor-membaca-nilai-semua-anggota-divisinya.md) (2027-01-01)

## Konteks

- Seseorang punya satu nilai akhir untuk semua divisinya. Supervisor membacanya bila orang itu anggota divisinya.
- Supervisor mengatur sendiri anggota divisinya. Keanggotaan saja karena itu bukan alasan yang cukup untuk membuka nilai akhir
  dan ringkasan pekerjaan seseorang di divisi lain.

## Keputusan

- Supervisor membaca dan memeriksa nilai seseorang hanya bila nilai tahun itu menghitung KPI atau proyek divisinya.
- Untuk nilai yang sudah ditetapkan, rincian yang tersimpan yang menentukan, bukan keanggotaan atau PIC saat ini.
- Daftar **Orang** untuk supervisor hanya memuat orang yang nilainya bisa ia buka, dan dirinya sendiri.
- Manager, admin, dan orang itu sendiri tidak berubah.

## Konsekuensi

- Anggota tanpa pekerjaan yang dihitung tidak ada di daftar nilai supervisor. Ia tetap ada di daftar anggota divisi.
- Orang yang dikeluarkan tetap terbaca selama nilainya menghitung pekerjaannya di divisi itu.
- Supervisor yang menjadikan seseorang PIC KPI dinilai di divisinya memang ikut membaca nilainya, karena KPI itu dihitung.
  Penetapan PIC tercatat di audit.
