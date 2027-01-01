# 0109. Supervisor membaca nilai akhir semua anggota divisinya

Status: Diterima (2027-01-01). Mengganti [0104](0104-supervisor-membaca-nilai-dari-pekerjaan-yang-dihitung.md).

## Konteks

- [0104](0104-supervisor-membaca-nilai-dari-pekerjaan-yang-dihitung.md) membatasi supervisor pada orang yang nilainya
  menghitung KPI atau proyek divisinya. Anggota lain hilang dari daftar **Orang**, dan nilainya tidak bisa diperiksa.
- Supervisor bertanggung jawab atas semua anggota divisinya, termasuk yang belum punya KPI atau proyek di sana.

## Keputusan

- Supervisor membaca dan memeriksa nilai akhir setiap anggota divisinya, juga bila nilai itu tidak menghitung KPI atau
  proyek divisi itu. Ini berlaku untuk nilai berjalan dan nilai yang sudah ditetapkan.
- Daftar **Orang** untuk supervisor memuat semua anggota divisinya. Akun nonaktif tanpa hasil di tahun itu
  tidak tampil, sama seperti untuk manager dan admin.
- Keanggotaan dibaca dari database di setiap permintaan.
- KPI dan proyek di divisi lain tetap tampil sebagai ringkasan: jumlah, rata-rata capaian, periode yang belum diisi, dan
  proyek tepat waktu.
- Orang yang dikeluarkan dari divisi mengikuti [0075](0075-nilai-akhir-per-orang.md): hasil KPI dan poin proyeknya tetap
  dihitung, dan supervisor divisi itu tetap membaca nilainya untuk tahun hasil tersebut. Tanpa hasil seperti itu, akses
  supervisor berakhir saat orang itu dikeluarkan.
- Orang di luar divisinya, divisi lain, dan organisasi lain tetap `404`. Staff hanya membaca nilainya sendiri.
- Penetapan, kunci, dan pembukaan nilai tidak berubah.

## Konsekuensi

- Supervisor mengatur sendiri anggota divisinya. Supervisor yang menambahkan seseorang ke divisinya ikut melihat nilai
  akhir orang itu di semua tahun selama ia menjadi anggota, termasuk ringkasan pekerjaannya di divisi lain. Tidak ada
  persetujuan dari orang itu, supervisor lain, atau manager.
- Kontrol yang tersisa adalah jejak, bukan pencegahan: penambahan anggota tercatat di audit (`division.member_add`) dengan
  pelaku, orang, dan waktunya. Membaca nilai tidak tercatat.
- Yang sudah dibaca tidak bisa ditarik. Mengeluarkan orang itu hanya menghentikan akses berikutnya.
- Tinjau ulang bila penambahan anggota dipakai untuk melihat nilai orang. Pilihannya: persetujuan untuk penambahan anggota,
  atau kembali ke pembatasan 0104.
