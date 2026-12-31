# 0089. Kelompok pribadi di Ditugaskan ke saya

Status: Diterima (2026-12-31). Diterapkan di kode (migrasi `000097`).

Mengganti sebagian [0081](0081-bilah-samping-daftar-dan-pembaca.md): **Daftar** pada **Ditugaskan ke saya**
dikelompokkan menurut status. Di tampilan lain dan di **Papan**, kelompoknya tetap status.

Melengkapi [0056](0056-papan-dan-kartu.md): kartu papan punya kotak centang.

## Konteks

Status dan tenggat adalah milik tim. Urutan mengerjakan tugas adalah milik setiap orang. Tanpa tempat untuk rencana
itu, orang mengubah tenggat atau urutan papan hanya untuk mengatur harinya sendiri, dan perubahan itu terlihat semua
orang.

## Keputusan

### Kelompok

- **Daftar** pada **Ditugaskan ke saya** punya empat kelompok: **Baru ditugaskan**, **Hari ini**, **Minggu depan**, dan
  **Nanti**. **Selesai** terpisah di bawahnya.
- Tugas yang belum pernah dipindah berada di **Baru ditugaskan**.
- Tugas dipindah dengan seret, menu ⋯, tekan lama di layar sentuh, atau **Alt+↑** / **Alt+↓**. Setiap pemindahan bisa
  diurungkan satu langkah.
- Tidak ada pemindahan otomatis. Tugas di **Hari ini** tetap di sana sampai pemiliknya memindahkannya.
- Sub-tugas ikut tampil, dengan nama induknya.

### Pribadi

- Kelompok dan urutan hanya bisa dibaca dan diubah pemiliknya. Pemindahan tidak dicatat di audit, tidak dikirim
  sebagai sinyal pembaruan, dan tidak memberi notifikasi.
- Status, tanggal, versi tugas, dan urutan papan tidak berubah.
- Saat seseorang tidak lagi menjadi PIC, tempatnya dihapus. Bila ditugaskan lagi, tugas itu kembali ke
  **Baru ditugaskan**.

### Centang di kartu papan

- Kartu di papan Tugas dan papan proyek punya kotak centang dengan aturan yang sama dengan Kalender: menandai selesai,
  atau mengajukan review bila tugasnya perlu review, dengan **Urungkan**.
- Kotak itu hanya tampil bagi PIC yang boleh mengubahnya. Kotak tidak tampil saat tugas terkunci atau dalam review.
- Mencentang tidak membuka tugas dan tidak memulai seret.

## Konsekuensi

- API baru: `GET /me/assigned-tasks`, `PUT /me/assigned-tasks/{task_id}/place`, dan
  `POST /me/assigned-tasks/{task_id}/place/undo`. Pemindahan memakai versi tempat, bukan versi tugas.
- Tab lain milik orang yang sama melihat perubahan setelah memuat ulang datanya.
- Bila jarak antartugas habis, server menomori ulang kelompok itu. Pemindahan sebelumnya di kelompok itu tidak bisa
  diurungkan lagi.
- Ini pengecualian dari aturan audit untuk mutasi bisnis: isinya rencana pribadi, bukan data pekerjaan.

## Alternatif yang ditolak

- **Kelompok dari tenggat**: sudah ada di Kalender dan filter tenggat, dan tidak bisa berbeda dari tenggat tim.
- **Pindah otomatis menurut tanggal**: tugas berpindah tanpa tindakan pemiliknya.
- **Papan memakai kelompok pribadi**: menyeret kartu akan berarti dua hal berbeda di papan yang tampak sama.
- **Disimpan di browser**: hilang saat berganti perangkat.
