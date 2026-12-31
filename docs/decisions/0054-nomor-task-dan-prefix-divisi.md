# 0054. Nomor task dan prefix divisi

Status: Diterima, diganti sebagian oleh [0058](0058-dua-belas-pemangkasan-fitur.md)

Bagian yang diganti: template project bukan lagi jalur pembuatan task.

## Konteks

Task hanya dikenali lewat judul dan UUID: route detail task memakai UUID, dan **Cari** di Tugas hanya
mencocokkan judul ([0040](0040-halaman-tugas-papan-tim.md)).

Task perlu nomor yang mudah disebut, misalnya `KEU-123`. Sejak
[0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md), setiap divisi adalah workspace
dengan isi kerja sendiri, dan task tidak bisa dipindah ke divisi lain. Karena itu nomor dan prefix
berlaku per divisi.

## Keputusan

### Bentuk nomor

- Setiap task, termasuk sub-task, punya nomor tampilan `PREFIX-n`.
- `PREFIX` milik divisi task. `n` adalah bilangan bulat yang mulai dari 1 dan naik satu untuk setiap
  task baru di divisi itu.
- `n` diambil dari penghitung milik divisi, yang dinaikkan dalam transaksi yang sama dengan pembuatan
  task. Kombinasi tenant, divisi, dan `n` unik.

### Prefix

- Prefix terdiri atas huruf besar A–Z dan angka 0–9, panjang 1–10 karakter.
- Prefix unik di seluruh organisasi: dua divisi tidak boleh memakai prefix yang sama.
- Prefix dibuat otomatis dari nama divisi saat divisi dibuat: 3 huruf pertama nama dalam huruf besar.
  Bila nama tidak punya huruf, prefix-nya `DIV`.
- Bila prefix otomatis sudah dipakai divisi lain, prefix mendapat akhiran angka berurutan mulai 2,
  misalnya `PEM`, `PEM2`, `PEM3`.
- Hanya admin yang boleh mengubah prefix. Perubahan prefix diaudit pada divisi.
- Setelah prefix diubah, semua task langsung tampil dengan prefix baru dan angka yang sama: `KEU-5`
  menjadi `FIN-5`. Teks lama yang memuat nomor lama tidak diperbarui.

### Nomor tidak pernah dipakai ulang

- Penghitung tidak pernah turun. Menghapus task tidak menurunkan penghitung.
- Bila penghitung tertinggal dari nomor terbesar yang ada, penghitung diperbaiki lebih dulu. Nomor
  yang sudah pernah dipakai tidak pernah diberikan lagi.
- Nomor tidak berubah saat task pindah project, KPI, status, atau posisi papan. Task tidak bisa pindah
  divisi, jadi nomornya tetap seumur task.

### Tampilan, route, dan Cari

- Nomor tampil di kartu papan, header Detail task, sheet task, dan panel Work.
- Route task menerima UUID atau nomor, misalnya `/tasks/KEU-123`. Nomor dicari di divisi aktif, dan
  pemirsa tetap harus boleh membaca task itu; bila tidak, jawabannya `404`. Nomor dengan prefix lama
  tidak lagi cocok. Setelah task ditemukan, nomor di alamat diganti UUID, sehingga halaman tetap terbuka saat divisi
  aktif berganti. Tautan di dalam aplikasi memakai UUID.
- **Cari** di Tugas mencocokkan nomor: teks berbentuk `PREFIX-n` yang cocok dengan prefix divisi aktif
  menemukan tepat task itu. Teks lain tetap dicocokkan dengan judul.

## Konsekuensi

- Nomor dari divisi lain tidak terbuka lewat route atau **Cari**, karena keduanya hanya mencari di
  divisi aktif. Tautan nomor dari divisi lain harus dibuka setelah berpindah divisi.
- Penghitung mengunci baris divisi di setiap pembuatan task. Pembuatan massal (template project, impor
  KPI) memegang lock lebih lama.
- Bentuk implementasi:
  - kolom `divisions.task_prefix` (`^[A-Z0-9]{1,10}$`, unik `(tenant_id, task_prefix)`),
    `divisions.task_counter` (`bigint NOT NULL DEFAULT 0`), dan `tasks.number` (`bigint NOT NULL`,
    unik `(tenant_id, division_id, number)`); task hanya menyimpan angka, dan prefix dibaca dari divisi
    saat ditampilkan;
  - semua jalur pembuatan task (dialog, kartu cepat, template project, seri berulang, impor KPI)
    menaikkan penghitung dengan `UPDATE … RETURNING` dalam transaksi yang sama; jalur yang terlewat
    gagal karena `NOT NULL`, jadi setiap jalur diuji;
  - `Task.number`, `Task.key`, dan `Division.task_prefix` di respons; `PATCH /divisions/{id}` menerima
    `task_prefix` (non-admin `403`); `GET /tasks?q=` mencocokkan `PREFIX-n` secara tepat;
    `GET /tasks/by-key?key=&division_id=` untuk resolver route (bentuk query karena bentrok dengan route `/tasks/{id}`);
  - audit `division.update` dengan prefix sebelum dan sesudah;
  - form prefix untuk admin di pengaturan divisi;
  - urutan lock penghitung dicatat di [Konkurensi dan urutan lock](../explanation/concurrency-and-locks.md).
- Kriteria terima rencana: 50 pembuatan bersamaan menghasilkan nomor unik.

## Alternatif yang ditolak

- **Pratinjau prefix di dialog Buat divisi**: dibuang. Prefix tampil setelah divisi dibuat.
