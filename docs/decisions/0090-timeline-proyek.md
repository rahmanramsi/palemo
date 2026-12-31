# 0090. Timeline proyek

Status: Diterima (2026-12-31). Diterapkan di kode.

Mengganti sebagian [0040](0040-halaman-tugas-papan-tim.md): halaman proyek punya dua tampilan. Kini ada tampilan **Daftar**, **Papan**, dan
**Timeline**.

Memakai aturan tanggal, warna, dan seret dari [0083](0083-kalender-tugas.md).

## Konteks

Daftar dan Papan proyek tidak menunjukkan urutan waktu, tugas yang bertumpuk, atau tugas yang melewati tanggal selesai
proyek. **Kalender** ada di Tugas, bukan di proyek, dan membagi pekerjaan panjang per minggu.

## Keputusan

- **Timeline** menampilkan satu baris per tugas dan satu batang dari tanggal mulai sampai tenggat. Tugas tanpa tanggal
  mulai menempati hari tenggatnya.
- Skalanya **Minggu**, **Bulan**, dan **Kuartal**. Bawaannya **Bulan**.
- Tugas dikelompokkan menurut **Status** atau **PIC**. Tugas dengan beberapa PIC tampil di setiap kelompoknya.
- Garis waktu digulir terus ke samping. **Hari ini** kembali ke hari ini.
- Skala, kelompok, dan tanggal ada di alamat.

### Mengubah jadwal

- Batang diseret untuk memindahkan tugas. Kedua ujungnya diseret untuk mengubah tanggal mulai atau tenggat.
- **Esc** membatalkan seret. Setiap perubahan bisa diurungkan.
- Klik di tempat kosong membuat tugas lima hari di kelompok itu.
- Tugas tanpa tenggat ada di panel sendiri dan bisa diseret ke sebuah tanggal.
- Tanggal selesai proyek tampil sebagai garis.
- Proyek yang selesai atau dibatalkan hanya bisa dibaca.

### Layar ponsel

Timeline tidak ditawarkan di ponsel. Alamatnya menampilkan **Daftar**.

## Konsekuensi

- `GET /projects/{id}/timeline` membaca tugas menurut rentang tanggal, paling lama 400 hari dan 100 tugas per halaman.
  Jumlah dan tinggi kelompok tidak bergantung pada rentang, sehingga baris tidak berpindah saat digulir.
- Web memuat rentang per 182 hari dan paling banyak tiga halaman sebelum menampilkan **Muat lainnya**.
- Mulai dan tenggat disimpan dalam satu perubahan dengan versi tugas. Jadwal yang sudah diubah orang lain tidak
  ditimpa.
- Penolakan panel tanpa tenggat di 0083 hanya berlaku untuk **Kalender**.

## Alternatif yang ditolak

- **Dependensi antartugas, garis rencana awal, dan jalur kritis**: butuh data yang belum dicatat, dan tidak dibutuhkan
  untuk melihat dan menggeser jadwal.
- **Kalender di halaman proyek**: proyek panjang terpotong per minggu dan urutannya tidak terlihat.
- **Timeline di ponsel**: batangnya terlalu pendek untuk dibaca dan diseret.
