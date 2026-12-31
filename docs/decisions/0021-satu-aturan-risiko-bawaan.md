# 0021. Satu aturan risiko bawaan

Status: Diterima; status `at_risk` dihapus oleh [0071](0071-tanpa-tanda-berisiko.md)

## Konteks

Supervisor dan manager perlu melihat KPI, objective, dan project yang berisiko. Belum ada data untuk
menentukan ambang per organisasi.

## Keputusan

- V1 punya satu aturan risiko bawaan yang tidak bisa diatur. Angka lain ditampilkan apa adanya.
- Aturan untuk KPI, objective, dan project:
  - progres (%) < waktu berjalan (%) − 10 poin → `at_risk`;
  - lewat tanggal selesai atau akhir tahun dan belum tercapai → `late`;
  - selain itu `on_track`.
- KPI: progres adalah pencapaian KPI (lihat
  [0016](0016-struktur-kerja-divisi-objective-kpi-task.md)); waktu berjalan adalah hari ke-n ÷ jumlah
  hari di tahun objective.
- Objective: progres adalah gabungan tertimbang pencapaian KPI-nya; waktu berjalan sama dengan KPI.
- Project: progres adalah task selesai ÷ total task; waktu berjalan adalah (hari ini − mulai) ÷
  (selesai − mulai).
- Antrean review dan beban kerja hanya menampilkan angka (lama menunggu, jumlah task per orang), tanpa
  tanda merah.

## Konsekuensi

- Toleransi 10 poin adalah usulan awal, bukan hasil data. Evaluasi ulang setelah data terkumpul.
