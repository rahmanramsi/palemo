# 0062. Perlu review hanya diatur di task

Status: Diterima dan diterapkan (keputusan pemilik, 2026-12-23)

Mengganti sebagian [0037](0037-review-opsional-dan-urutan-papan-task.md) (review wajib dari project dan
objective), [0048](0048-papan-task-bebas-dan-review-tidak-menahan.md) (rujukannya ke induk),
[0058](0058-dua-belas-pemangkasan-fitur.md) (form project),
[0059](0059-anggota-divisi-boleh-mengubah-task.md) (tanda saat task pindah), dan
[0060](0060-ubah-task-langsung-dan-review-di-detail-task.md) (pemulihan tanda saat **Urungkan**).

## Konteks

Perlu review bisa diatur di task, project, dan objective. Tanda dari project atau objective tidak bisa
dimatikan di task, dan aturannya sulit dipahami pengguna.

## Keputusan

- Perlu review hanya diatur di task.
- Pengaturan "Wajibkan review tugas" di project dan objective dihapus.
- Memindahkan task ke project atau KPI lain tidak mengubah Perlu review.
- Task yang sudah ditandai tetap ditandai. Siapa yang boleh mematikannya tidak berubah.
- Arti tandanya tidak berubah: task Selesai baru dihitung ke progres setelah disetujui.

## Konsekuensi

- Tidak ada lagi jaminan bahwa semua task di satu project atau objective diperiksa. Setiap task harus
  ditandai sendiri.
- Aturan yang mengunci tanda karena induk, dan pemulihannya saat Urungkan, tidak diperlukan lagi.

## Rincian teknis

Bagian ini mencatat pilihan implementasi, bukan keputusan pemilik.

- **Migrasi `000086`** menghapus `projects.review_required` dan `objectives.review_required`. Sebelum itu,
  task dan seri berulang yang masih berjalan di bawah induk yang mewajibkan review ditandai, dengan
  `review_required_by` kosong.
- **Task Selesai tanpa persetujuan** tidak ditandai migrasi, karena task itu akan berhenti dihitung ke
  progres.
- **Migrasi turun** mengembalikan kedua kolom dengan nilai `false`. Setelan lama induk tidak bisa
  dipulihkan. Task yang sudah ditandai tetap ditandai.
- **API**: `review_required` hilang dari project dan objective; `review_required_by_parent` dan
  `422 review_required_by_parent` dihapus.
- **Pindah dan Urungkan** tidak mengubah `review_required` maupun `review_required_by`, juga untuk sub-task
  yang ikut pindah.
- **Impor KPI dari Excel** membuat task tanpa tanda. Task dari seri berulang mengikuti setelan serinya.
- **Log audit**: event lama tetap terbaca, termasuk `review_required` di project dan objective serta
  `review_required_by_parent` di task.
