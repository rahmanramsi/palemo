# 0074. Komentar terpisah dari aktivitas, dan teks aplikasi yang ringkas

Status: Diterima (keputusan pemilik, 2026-12-26). Diterapkan di kode.

## Konteks

Di Detail task, komentar dan riwayat perubahan tampil dalam satu alur berjudul **Aktivitas**
([0063](0063-susunan-detail-task.md)). Pemilik menilai komentar tidak seharusnya ada di Aktivitas.

Banyak teks aplikasi berbunyi seperti percakapan, misalnya "Hapus atau pindahkan tugasnya dulu."

## Keputusan

- Bagian bawah Detail task berjudul **Komentar** dan hanya berisi komentar. Riwayat perubahan dibuka lewat
  menu **⋯**. Ini mengganti aturan "Komentar dan aktivitas jadi satu alur" di 0063.
- Teks aplikasi menyebut keadaan, bukan menyuruh atau bercerita: "Masih ada 3 tugas".
- 107 teks diganti sesuai daftar yang disetujui pemilik.
- Satu istilah untuk satu hal: **tugas** (bukan "task") dan **file** (bukan "berkas").
