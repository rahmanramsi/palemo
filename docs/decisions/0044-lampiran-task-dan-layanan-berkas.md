# 0044. Lampiran task dan layanan berkas bersama

Status: Diterima, diganti sebagian oleh [0058](0058-dua-belas-pemangkasan-fitur.md)

Diperluas oleh [0091](0091-berkas-tempel-jadi-lampiran.md): berkas yang ditempel ke komentar atau deskripsi task menjadi
lampiran.

Bagian yang diganti: unggahan tidak lagi mengirim notifikasi `attachment_added`. Sinyal SSE
`task.attachments` dan bagian lain tetap berlaku.

## Konteks

Staff perlu melampirkan foto dan dokumen hasil kerja ke task. Bukti realisasi KPI
([0045](0045-bukti-realisasi-kpi.md)) membutuhkan mekanisme unggah yang sama. Rekomendasi aslinya ada
di [riset kolaborasi task](../../apps/web/research/task-collaboration.md) bagian A6 dan B9. Bagian
**Penyimpangan dari riset** di bawah mencatat hal yang dibuat berbeda.

Semua batas adalah konfigurasi instance dengan nilai default.

## Keputusan

### Layanan berkas `internal/files`

Satu layanan dipakai lampiran task dan bukti KPI. Alurnya:

1. **Siapkan**: transaksi pendek memeriksa hak atas induk (task atau check-in) sebelum body dibaca.
2. **Stage**: body mentah dibaca secara streaming, tidak ditampung di memori:
   1. 8 KB pertama dicocokkan dengan ekstensi nama berkas.
   2. Isi dialirkan ke object store sambil dihitung SHA-256-nya. CSV juga diperiksa sebagai teks.
   3. DOCX, XLSX, dan PPTX diperiksa di level kontainer lewat range read.
   4. Bila gagal, objek dihapus.
3. **Commit**: satu transaksi memesan kuota, menyisipkan baris `stored_files` dan baris induk,
   mencatat audit, dan mengirim notifikasi.
4. **Buang**: objek dihapus bila commit gagal atau request ternyata replay idempotensi.

Pembersih yatim menangani objek yang tertinggal karena proses mati di tengah alur.

### Tipe yang diterima

- Allowlist: JPEG, PNG, WebP, PDF, DOCX, XLSX, PPTX, dan CSV. Ekstensi menentukan tipe yang
  diharapkan. Signature isi harus cocok. `Content-Type` dari klien diabaikan.
- OOXML harus punya `[Content_Types].xml` dengan `Override` part utama bertipe yang benar, paling
  banyak 10.000 entri dan 250 MiB setelah dekompresi, tanpa `vbaProject.bin`, `.exe`, `.dll`, atau
  DTD.
- CSV harus UTF-8 valid, tanpa NUL, dan tanpa markup (`<script`, `<html`, `<svg`, `<?xml`,
  `<!doctype`).
- HTML, SVG, ZIP mentah, executable, ekstensi lain, dan isi yang tidak cocok ditolak dengan `415`
  `file_type_not_allowed`.
- Nama berkas disimpan sebagai metadata tampilan: path, karakter kontrol, karakter format Unicode,
  dan `..` dibuang; paling banyak 200 karakter.

### Batas

| Batas | Default | Variabel | Galat |
|---|---|---|---|
| Ukuran per berkas | 25 MiB (maks. 64 MiB) | `PALEMO_UPLOAD_MAX_BYTES` | `413` `payload_too_large` |
| Kuota per tenant | 5 GiB | `PALEMO_UPLOAD_TENANT_QUOTA_BYTES` | `409` `storage_quota_exceeded` |
| Lampiran per task | 20 | — | `409` `attachment_limit_reached` |
| Unggahan bersamaan | 8 per instance, 2 per user | — | menunggu slot |
| Laju unggah | 30 per menit per user | — | `429` |

- `Content-Length` wajib. Request chunked mendapat `411` `length_required`.
- Kuota dipesan dengan upsert bersyarat di `tenant_file_usage` dalam transaksi commit. Trigger
  `stored_files_release_usage` mengembalikan kuota saat berkas ditandai terhapus.
- Upload dan unduhan punya batas waktu 2 menit.

### Pemindaian malware

Pemindaian ClamAV bersifat opsional dan mati secara default. Bila `PALEMO_UPLOAD_CLAMD_ADDR` diisi
(`host:port` atau `unix:/path`), berkas baru berstatus `pending` dan job River `stored_file_scan` mengirimnya
ke `clamd` dengan `zINSTREAM`. Berkas bersih menjadi `available`. Berkas terinfeksi menjadi `blocked`
dan lampiran atau buktinya dihapus. Selama `pending`, unduhan ditolak dengan `409` `file_not_ready`
dan UI menampilkan **Memindai**.

### Unduhan

- Selalu lewat API dengan pemeriksaan hak baca induk setiap request, tanpa presigned URL.
- Header: `Content-Disposition: attachment` dengan `filename` ASCII dan `filename*` UTF-8,
  `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, dan `Content-Type` hasil validasi
  server.
- `?inline=true` menghasilkan `inline` hanya untuk JPEG, PNG, dan WebP. Tipe lain tetap
  `attachment`.

### Lampiran task

- **Unggah** memakai aksi `task.attach`, dengan aturan yang sama seperti `task.comment` (tim task,
  [0043](0043-komentar-follow-dan-mention-task.md)). Aksi ini ikut ditolak untuk project atau KPI yang
  diarsipkan, dan untuk task `done` atau `rejected` (`409` `task_closed`).
- **Daftar dan unduh** mengikuti `task.read`. Task yang tidak terbaca, termasuk dari divisi atau
  tenant lain, mendapat `404`.
- **Hapus**: pengunggah selama task belum `done` atau `rejected`, atau admin kapan saja untuk
  moderasi. Penghapusan bersifat lunak dan idempoten. Menghapus lampiran yang sudah terhapus
  mengembalikan `204` tanpa audit kedua.
- `tasks.attachment_count` (0–1.000) dijaga di transaksi yang sama dan ditampilkan sebagai ikon
  penjepit kertas dengan angka di kartu papan.
- Unggahan mengirim notifikasi `attachment_added` ke pengikut task selain pelaku, dan trigger
  `task_attachments_signal_change` mengirim event SSE `task.attachments`.
- Audit `task_attachment.create` dan `task_attachment.delete` memakai entitas `task` dengan
  `attachment_id`, ukuran, tipe, SHA-256, dan status. Nama berkas tidak dicatat.

### Retensi

- Job periodik `stored_file_purge` menghapus objek berkas yang ditandai terhapus lebih dari 1 jam, lalu
  mengisi `purged_at`.
- Lampiran task yang dihapus lebih dari 24 jam ikut ditandai terhapus.
- Job `stored_file_orphan_cleanup` (bila `PALEMO_OBJECT_STORE_ORPHAN_CLEANUP` aktif) menghapus objek di
  bawah `files/` yang berumur lebih dari 2 jam dan tidak punya baris `stored_files`.

### Penyimpangan dari riset

- **Kunci objek** `files/{tenant_id}/{file_id}`, bukan
  `tenants/{tenant_id}/tasks/{task_id}/attachments/{id}`. Satu bentuk kunci dipakai semua tujuan,
  dan pembersih yatim memetakan kunci ke tenant dan baris tanpa mengetahui induknya.
- **Tabel bersama `stored_files`** memegang status, kuota, dan siklus hidup objek. `task_attachments`
  dan `kpi_checkin_evidence` merujuknya dengan id yang sama.
- **Idempotensi tertunda.** Middleware idempotensi menampung body untuk fingerprint, sehingga tidak
  cocok untuk streaming. Dua operasi unggah memakai `idempotency.Deferred`: fingerprint memuat
  SHA-256 isi, dihitung setelah streaming. Replay mengembalikan respons tersimpan dan objek yang
  baru di-stage dihapus. Kunci yang dipakai ulang dengan isi lain mendapat `422`.
- **Hak unggah** mengikuti `task.comment`, bukan aturan `task.move`. Siapa pun yang boleh berdiskusi
  di task boleh melampirkan berkas.
- **Audit di entitas induk** (`task`, lihat juga `kpi`), sehingga lampiran tampil di Aktivitas task
  tanpa tipe entitas audit baru.
- **Hapus tidak diblokir arsip.** Pengunggah dan admin tetap bisa menghapus lampiran di project atau
  KPI yang diarsipkan, misalnya untuk menghapus data pribadi yang salah unggah.
- **Gambar tidak di-encode ulang.** Metadata EXIF, termasuk lokasi GPS, ikut tersimpan.

## Konsekuensi

- Rumus spreadsheet di CSV (`=`, `+`, `-`, `@` di awal sel) tidak diubah. Risiko formula injection
  diterima karena berkas selalu diunduh sebagai attachment dan isinya milik tim sendiri.
- Tanpa ClamAV, berkas langsung `available`. Setelan instance belum menampilkan status "tidak
  dipindai".
- Unggahan di atas 64 MiB butuh multipart upload yang belum didukung `objectstore.Put`.
- Lampiran di komentar, versi lampiran, dan pratinjau PDF ditunda.
