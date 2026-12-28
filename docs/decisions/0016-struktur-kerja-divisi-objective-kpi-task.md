# 0016. Struktur kerja: divisi, objective, KPI, dan task

Status: Diterima, diganti sebagian oleh [0053](0053-status-backlog-terhambat-dan-ditolak-gabungan.md), [0055](0055-sub-task-menggantikan-checklist.md), [0058](0058-dua-belas-pemangkasan-fitur.md), dan [0068](0068-tanpa-sumber-manual-pada-kpi.md)

Bagian yang diganti 0058: project tidak bisa lagi dibuat dari template.

## Konteks

Setiap divisi punya visi, misi, dan objective tahunan. Pekerjaan di luar rencana tetap perlu tempat.
Hierarki aplikasi lama (Company → Division → Team → Project → Task) tidak memisahkan tujuan dari
pekerjaan dan menjadikan tim pemilik pekerjaan.

## Keputusan

Struktur kerja Palemo v2:

```
Company
 └─ Division ── visi (1 teks), misi (daftar)
     ├─ Team ── kelompok orang di divisi (tanpa pimpinan, bukan pemilik pekerjaan)
     ├─ Objective ── pernyataan tujuan tahunan (tanpa angka sendiri)
     │    └─ KPI ── alat ukur: target, realisasi, bobot
     │         └─ Task ── Checklist
     ├─ Project ── pekerjaan tak terduga atau di luar rencana, setara dengan Objective
     │    └─ Task ── Checklist
     └─ Task lepas ── tanpa KPI atau Project, tetap milik divisi
```

- Visi, misi, dan objective hanya ada di level divisi. Tidak ada visi, misi, atau objective
  perusahaan.
- **Misi**: daftar bernomor per divisi (`division_missions`: teks, urutan, `archived_at`), tanpa
  periode. Misi diarsipkan, tidak dihapus, sehingga objective lama tetap menunjuk misi yang berlaku
  saat itu. Visi tetap satu teks.
- **Objective**: milik satu divisi; punya `year`, nama, dan deskripsi. `mission_id` wajib dan harus
  misi aktif divisi yang sama saat objective dibuat atau misinya diganti (lihat
  [0001](0001-mission-id-wajib-saat-membuat-objective.md)). Objective tetap sah bila misinya kemudian
  diarsipkan. Divisi tanpa misi aktif belum bisa membuat objective.
- Pencapaian objective dihitung dari KPI. Pencapaian misi per tahun adalah rata-rata pencapaian
  objective tahun itu yang menunjuk misi tersebut.
- **KPI**: milik satu objective; punya nama, satuan, nilai awal, target, realisasi, dan arah (makin
  tinggi atau makin rendah makin baik). Pencapaian KPI = (realisasi − nilai awal) ÷ (target − nilai
  awal), dibalik bila makin rendah makin baik.
- KPI dalam satu objective punya **bobot** dengan total 100%, dibagi rata secara bawaan. Pencapaian
  objective adalah rata-rata tertimbang pencapaian KPI. API menolak simpan bila total bobot ≠ 100%.
- Task di objective harus berada di bawah KPI. Tidak ada task langsung di bawah objective.
- Setiap KPI boleh punya PIC (`pic_id`, opsional): anggota divisi yang sama. PIC boleh memperbarui realisasi KPI-nya.
  Aturan banyak PIC ada di [0024](0024-banyak-pic-dan-reviewer-task.md).
- KPI dibuat dan diubah oleh supervisor divisi, manager, dan admin (lihat
  [0023](0023-hak-akses-struktur-kerja.md)).
- Realisasi KPI bisa otomatis dari task. Setiap KPI punya `actual_source`:
  - `manual`: diisi supervisor, manager, atau PIC, untuk angka dari luar Palemo;
  - `tasks_done`: jumlah task selesai di KPI itu;
  - `tasks_done_percent`: task selesai ÷ total task di KPI itu × 100.

  Nilai otomatis dihitung saat dibaca dengan query agregat, tidak disimpan, dan tidak bisa diedit.
  Jenis sumber otomatis bisa ditambah nanti.
- **Project**: milik satu divisi; punya tanggal mulai dan selesai; selesai bila semua task selesai.
  Project bisa dibuat dari template.
- **Task**: selalu punya `division_id`. `kpi_id` dan `project_id` boleh kosong, tetapi paling banyak
  satu yang terisi (`CHECK num_nonnulls(kpi_id, project_id) <= 1`). Keduanya kosong berarti task
  lepas.
- Tabel `objectives`, `kpis`, dan `projects` terpisah dan menggantikan rancangan `initiatives`. Objective tidak memegang task langsung, jadi
  tidak ada alasan menyatukannya dengan project.
- Milestone dan sub-project tidak ada di v1.

## Konsekuensi

- Data pencapaian KPI dan objective per divisi serta kontribusi tiap orang tersedia untuk penilaian
  akhir tahun. Desain penilaiannya belum diputuskan.
- Aturan check-in, periode, dan pekerjaan terbuka ada di [Aturan domain](../explanation/domain-rules.md).
