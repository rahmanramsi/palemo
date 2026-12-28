# 0075. Nilai akhir per orang dan laporan akhir tahun

Status: Diterima (keputusan pemilik, 2026-12-26). Diterapkan di kode (migrasi `000091`; aturan
28 Desember 2026: migrasi `000092` dan `000093`).
Mengganti kalimat "Nilai akhir hanya
untuk divisi, tidak untuk orang" di [0067](0067-nilai-akhir-divisi-dengan-proyek.md).

## Konteks

Setiap akhir tahun, tiap divisi membuat laporan pencapaian sampai tingkat orang. Nilai akhir di laporan itu
menentukan bonus akhir tahun.

## Keputusan

- Setiap orang punya **nilai akhir** = capaian KPI + nilai proyek.
- **Capaian KPI** adalah rata-rata capaian KPI yang PIC-nya orang itu. Setiap KPI bernilai sama.
- **Nilai proyek**: +5 untuk setiap proyek yang selesai tepat waktu, paling banyak 20.
- **Tugas** tidak masuk ke nilai.
- **Nilai divisi** tidak memengaruhi nilai orang.
- **Manager boleh menyesuaikan nilai**, dengan alasan yang wajib diisi dan tercatat.
- **KPI yang tidak diisi** sampai batas akhir bernilai 0.
- **Laporan divisi berupa halaman** di aplikasi, bukan file. Halamannya adalah **Kinerja ‹Divisi›**
  ([0077](0077-kinerja-divisi-sekaligus-laporan.md)).
- Rancangan yang disetujui: daftar **Orang** di Kinerja divisi, halaman nilai satu orang, dan nilai sendiri di
  **KPI saya**. Supervisor memeriksa dan memberi catatan, manager menetapkan, lalu nilai terkunci.
- Setiap orang melihat nilainya sendiri, tidak melihat nilai orang lain.
- Capaian tiap KPI dihitung paling tinggi 100%, jadi nilai akhir paling tinggi 120.
- KPI yang hanya dipantau tidak dihitung. KPI dengan beberapa PIC dihitung penuh untuk setiap PIC.
- Orang di beberapa divisi punya satu nilai dari semua KPI-nya.
- Poin proyek hanya untuk orang yang menyelesaikan minimal satu tugas di proyek itu.
- Tidak ada yang menetapkan nilainya sendiri, kecuali satu-satunya admin atau manager (lihat bagian terakhir).

Nilai akhir divisi di 0067 tidak berubah.

## Aturan penetapan, disetujui pemilik 26 Desember 2026

- Nilai bisa ditetapkan mulai 1 Desember tahun itu.
- Pemeriksaan supervisor tidak wajib, karena ada divisi tanpa supervisor.
- Nilai yang sudah terkunci bisa dibuka admin dan manager, dengan alasan. Tidak ada yang membuka nilainya sendiri.
- Supervisor melihat rincian KPI di divisinya saja; KPI orang itu di divisi lain tampil sebagai ringkasan.
- Palemo berhenti di nilai. Jumlah bonus tidak dihitung di aplikasi.

## Aturan tambahan, diputuskan pemilik 28 Desember 2026

- Hasil KPI orang yang dikeluarkan dari divisi tetap dihitung di nilainya.
- Untuk KPI dengan perhitungan rata-rata atau nilai terakhir, periode yang tidak diisi sampai batas akhir bernilai 0.
- Bila tidak ada admin atau manager aktif lain, satu-satunya admin atau manager boleh menetapkan nilainya sendiri.
- Orang itu bisa membaca catatan supervisor tentang dirinya.
- Menyelesaikan sub-tugas cukup untuk mendapat poin proyek.
- Bila nilai ditetapkan sebelum batas akhir, hanya periode yang sudah berakhir yang dihitung 0. Periode yang masih
  berjalan diabaikan.
- Poin proyek orang yang dikeluarkan dari divisi tetap dihitung.
- Satu-satunya admin atau manager tetap tidak boleh membuka nilainya sendiri yang sudah terkunci.
