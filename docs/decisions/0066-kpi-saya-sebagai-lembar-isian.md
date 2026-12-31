# 0066. KPI saya sebagai lembar isian

Status: Diterima (2026-12-24), diganti sebagian oleh
[0069](0069-halaman-awal-tanpa-dashboard.md),
[0081](0081-bilah-samping-daftar-dan-pembaca.md), dan [0088](0088-ruang-strategi.md).
Diterapkan di kode 2026-12-24.

Bagian yang diganti 0081: KPI terbuka di samping daftarnya, bukan di halaman terpisah.

Bagian yang diganti 0088: letaknya. **KPI saya** kini tab di **Tujuan**, dan KPI terbuka di panel samping.

## Konteks

Setiap angka realisasi diisi lewat satu dialog. **Isi semua** hanya tampil menjelang batas waktu dan tetap
membuka dialog satu per satu. KPI yang bisa diisi bercampur dengan yang tidak, dan dialognya tidak
menunjukkan target atau angka periode sebelumnya.

## Keputusan

- **Perlu diisi** ada di paling atas: satu baris per KPI dan periode yang sudah waktunya, yang terlambat
  paling dulu. Barisnya berisi nama KPI, objective, target, angka terakhir, kolom isian dengan periode dan
  satuan, serta ikon klip untuk catatan dan bukti.
- Periode yang terlewat mendapat baris sendiri.
- Enter atau panah bawah pindah ke isian berikutnya, panah atas ke sebelumnya.
- Satu tombol **Simpan** menyimpan semua angka yang terisi. Tidak tersimpan otomatis.
- Setiap baris berhasil atau gagal sendiri. Baris yang gagal tetap berisi angkanya dan menampilkan alasan.
- Catatan dan bukti dibuka lewat ikon klip, tanpa teks tetap di sebelahnya. Bila bukti wajib dan angka sudah
  diketik tanpa bukti, ikonnya berwarna peringatan dan **Lampirkan bukti** tampil di bawah isian. Tanpa
  bukti, baris itu tidak tersimpan dan bagian buktinya terbuka.
- Meninggalkan halaman dengan isian yang belum disimpan bertanya dulu.
- **KPI lainnya** ada di bawah sebagai daftar ringkas: yang sudah terisi, dipantau, atau dihitung dari
  tugas. Periode berjalan yang belum waktunya bisa diisi lebih awal lewat tombol **Isi** di sana.
- Mengoreksi angka lama tetap lewat Detail KPI.
- Alur **Isi semua** yang membuka dialog berurutan dihapus.

- Realisasi periode terakhir tahun itu (Desember, triwulan IV, tahunan) boleh diisi dan dikoreksi sampai
  **6 Januari** oleh yang biasanya berhak. Setelah itu tahun tertutup kecuali bagi admin. Hanya realisasi
  yang dilonggarkan; objective, KPI, dan target tetap tertutup sejak 1 Januari.
- Angka di menu **KPI saya** menghitung jumlah isian, sama dengan **Perlu diisi**. Tombol **KPI** pada
  halaman Tugas dihapus oleh [0069](0069-halaman-awal-tanpa-dashboard.md).

## Konsekuensi

- Dialog **Isi realisasi** tetap dipakai di Detail KPI dan Detail objective.
