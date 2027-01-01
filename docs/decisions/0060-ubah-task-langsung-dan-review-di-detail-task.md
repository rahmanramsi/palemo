# 0060. Mengubah task langsung di Detail task dan memutuskan review di sana

Status: Diterima (2026-12-23), diganti sebagian oleh
[0062](0062-perlu-review-hanya-di-task.md) dan [0063](0063-susunan-detail-task.md)

Siapa yang boleh mengubah task diatur di [0059](0059-anggota-divisi-boleh-mengubah-task.md).

Mengganti sebagian [0052](0052-sematkan-ikuti-tunda-dan-urungkan.md) (daftar perubahan task yang bisa
diurungkan) dan [0058](0058-dua-belas-pemangkasan-fitur.md) (dialog **Ubah** task dan halaman review).

## Konteks

PIC, reviewer, dan deskripsi tampil sebagai teks di Detail task, dan mengubahnya butuh menu serta
dialog. Mengganti satu PIC butuh sekitar enam klik. Halaman Detail review mengulang isi Detail task,
sehingga reviewer berpindah-pindah di antara keduanya.

## Keputusan

- PIC, reviewer, deskripsi, judul, prioritas, dan tanggal diubah langsung di tempatnya di Detail task,
  baik di halaman penuh maupun di panel samping.
- PIC, reviewer, prioritas, dan tanggal langsung tersimpan setelah dipilih, dengan **Urungkan**. Ini
  menambah ganti reviewer ke daftar di [0052](0052-sematkan-ikuti-tunda-dan-urungkan.md).
- Deskripsi disimpan dengan **Simpan** atau dibatalkan dengan **Batal**, tidak otomatis.
- Judul diubah dengan mengekliknya: Enter menyimpan, Escape membatalkan.
- Proyek atau KPI ("Bagian dari", sejak [0111](0111-form-buat-tugas-menyebut-kpi.md) **KPI atau proyek**) juga diubah langsung dan langsung tersimpan dengan **Urungkan**.
- **Perlu review** diatur dari menu ⋯, dan dialog **Ubah** dihapus.
- Saat PIC pendukung dijadikan PIC utama, PIC utama lama menjadi PIC pendukung. Memilih orang yang
  belum menjadi PIC mengganti PIC utama; PIC pendukung tetap. Daftar PIC punya pilihan **Tanpa PIC**.
- Membuka pilihan tidak menggeser isi halaman.
- Bagian yang terkunci tampil sebagai teks biasa dengan alasannya di tooltip.
- Halaman Detail review dihapus. Reviewer yang berhak memutuskan di Detail task: catatan, Setujui,
  Minta revisi, dan Tolak. Aturan keputusan review tidak berubah.
- Antrean review tetap ada dan membuka Detail task. Tautan lama ke Detail review membuka Detail task.

## Konsekuensi

- Setiap bagian yang disimpan sendiri menaikkan versi task, jadi bentrok versi harus ditangani per
  bagian tanpa membuang teks yang sudah diketik.
- Reviewer kehilangan tampilan ringkas khusus keputusan, tetapi melihat komentar, lampiran, dan
  sub-task di halaman yang sama.
- Tooltip tidak terlihat di layar sentuh, jadi alasan kunci juga tampil sebagai teks di banner atau di
  bawah nilai.

## Rincian teknis

Bagian ini mencatat pilihan implementasi. Perilaku layarnya ada di
[Pola layar: Detail task](../design/screen-patterns.md#detail-task).

- **Versi**: setiap kontrol memakai versi task saat kontrol itu dibuka (`If-Match`). Bentrok pada
  pilihan menampilkan toast dengan **Muat ulang**. Untuk judul dan deskripsi, web mengirim ulang
  otomatis (paling banyak 3 kali) bila teks itu sendiri tidak diubah orang lain; bila diubah, teks orang
  lain ditampilkan dan yang sudah diketik tetap ada.
- **Satu simpan pada satu waktu**: selama satu perubahan task disimpan, termasuk urungkan, kontrol lain
  di task itu tidak menyimpan. Isian yang disimpan menampilkan spinner; isian lain meredup.
- **PIC utama**: aturan promosi ada di server, untuk setiap pemanggil `assignee_id`. PIC utama lama
  menjadi PIC pendukung pertama; `null` melepas semua PIC.
- **Urungkan proyek atau KPI**: `PATCH /tasks/{id}` dengan `undo_context_change: true` serta
  `project_id` dan `kpi_id` sebelumnya juga memulihkan sub-task yang ikut pindah dan kolom papannya.
  Setelan review tidak berubah saat pindah, jadi tidak dipulihkan ([0062](0062-perlu-review-hanya-di-task.md)). Server mencocokkannya dengan baris audit perubahan itu, jadi tidak perlu kolom baru. Aturannya
  ada di [Aturan domain](../explanation/domain-rules.md#urungkan-pindah-proyek-atau-kpi).
- **Urungkan hanya bila akan diterima**: toast menawarkan **Urungkan** hanya bila `permissions` di
  respons perubahan mengizinkan kebalikannya. Pengecualiannya perpindahan sendiri ke Selesai dan reviewer
  yang menambahkan diri kembali ([0059](0059-anggota-divisi-boleh-mengubah-task.md)).
- **Batas waktu urungkan**: 8 detik hanya berlaku di toast. Server menerima urungkan proyek atau KPI
  sampai versi task berubah.
- **Pilihan proyek dan KPI**: proyek aktif dan KPI dicari di server, 20 per pencarian. `GET /kpis`
  mendapat parameter `q` yang mencocokkan nama KPI atau objective.
- **Judul**: tombol **Simpan** dan **Batal** muncul di bawah isian setelah teks berubah, supaya judul
  bisa disimpan tanpa keyboard fisik.
- **Perlu review**: mengubahnya menampilkan toast tanpa **Urungkan**.
- **Keputusan review**: tombol keputusan ada di bar bawah halaman penuh, dan di dalam bagian
  **Keputusan** di panel samping. `/reviews/$reviewId` memuat review lalu mengalihkan ke task dengan
  mempertahankan `from`. Bila review sudah diputuskan atau ditarik orang lain, catatan yang sudah
  diketik tetap tampil.
- **Toast** berada di atas panel, drawer, dan dialog, supaya **Urungkan** bisa dipilih saat panel task
  terbuka.
- Tidak ada migrasi.
