# 0045. Bukti hasil pada realisasi KPI

Status: Diterima

## Konteks

PermenPANRB 6/2022 meminta kinerja didokumentasikan dengan bukti dukung atas hasil kerja, bukan bukti
aktivitas. Aplikasi OKR yang dibandingkan membuat bukti opsional per update. Rekomendasinya ada di
[riset kolaborasi task](../../apps/web/research/task-collaboration.md) bagian A9. Penyimpanan berkas
memakai layanan dari [0044](0044-lampiran-task-dan-layanan-berkas.md).

## Keputusan

### Model

- Tabel `kpi_checkin_evidence` menyimpan bukti per check-in dengan tiga jenis:
  - `file`: merujuk `stored_files` (satu berkas hanya untuk satu bukti).
  - `url`: tautan `http` atau `https`, 8–2.048 karakter, dengan judul opsional 1–200 karakter.
  - `knowledge`: merujuk `knowledge_items`.
- Paling banyak 10 bukti per check-in (`409` `evidence_limit_reached`). Tautan atau knowledge yang
  sama dua kali di check-in yang sama ditolak (`409` `evidence_duplicate`).
- URL dinormalkan di server: spasi di tepi dipangkas. Skema selain `http` dan `https`, URL tanpa
  host, dan URL berisi kredensial ditolak dengan `422`, field `url`, kode `invalid_url`.
- RLS `ENABLE` dan `FORCE`. Baris hanya bisa disisipkan dan dihapus; bukti tidak diubah di tempat.
- Menghapus check-in menghapus buktinya lewat `ON DELETE CASCADE`. Trigger
  `kpi_checkin_evidence_release_file` menandai berkasnya terhapus, sehingga kuota kembali dan objek
  dibersihkan job `stored_file_purge`.
- `KpiCheckin.evidence_count` dihitung di query daftar check-in dengan subquery berindeks, tanpa
  request per periode.

### Hak

- Membaca dan mengunduh bukti mengikuti hak baca KPI. KPI dari divisi lain yang tidak terbaca, atau
  dari tenant lain, mendapat `404`.
- Menambah dan menghapus bukti mengikuti aturan `can_checkin` yang sama dengan mengisi realisasi,
  termasuk kunci periode dan tahun. Respons daftar membawa `can_edit` sebagai petunjuk tampilan.
- Knowledge yang tidak bisa dibaca penambah ditolak dengan `422` field `knowledge_id` kode
  `not_found`. Saat dibaca, knowledge yang tidak terbaca pemirsa tampil tanpa judul dan tanpa
  tautan.
- Audit `kpi.checkin_evidence_add` dan `kpi.checkin_evidence_remove` di entitas `kpi` dengan
  `checkin_id`, `evidence_id`, dan jenis. URL, judul, dan nama berkas tidak dicatat.

### UI

- Dialog **Isi realisasi** punya bagian **Bukti hasil** dengan penghitung `n/10`, tooltip "Bukti hasil
  kerja, bukan bukti aktivitas", serta tombol **Tambah berkas**, **Tambah tautan**, dan **Tambah
  pengetahuan**.
- Untuk periode tanpa check-in, bukti disimpan sebagai draf di dialog dan diunggah setelah realisasi
  tersimpan. Untuk check-in yang sudah ada, bukti langsung disimpan.
- Riwayat periode di Detail KPI menampilkan penanda penjepit kertas dengan jumlah bukti. Penanda itu
  membuka daftar bukti dengan tautan, knowledge, dan tombol unduh.

### Penyimpangan dari riset

- **Bukti opsional.** Pengaturan "bukti wajib" per KPI dan tanda "bukti kurang" dari
  supervisor dicatat di [0047](0047-digest-feedback-bukti-wajib-dan-pengikut.md).
- **Batas unggah untuk periode baru** belum dikirim API karena `UploadLimits` hanya ada di respons
  daftar bukti sebuah check-in. Klien memakai salinan batas default (25 MiB dan allowlist yang sama)
  sampai check-in tersimpan. Server tetap memvalidasi setiap unggahan.

## Konsekuensi

- Bukti bisa ditambah setelah realisasi diisi selama periode masih bisa diubah PIC.
- Bila instance mengubah `PALEMO_UPLOAD_MAX_BYTES`, pengecekan awal di klien untuk periode baru
  memakai batas default. Server tetap menolak berkas yang melebihi batas instance.
