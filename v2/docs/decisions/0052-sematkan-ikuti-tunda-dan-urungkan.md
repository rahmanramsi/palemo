# 0052. Sematkan, ikuti, tunda, dan urungkan

Status: Diterima, diganti sebagian oleh [0058](0058-dua-belas-pemangkasan-fitur.md) dan
[0060](0060-ubah-task-langsung-dan-review-di-detail-task.md)

Bagian yang diganti 0058: setelan batas tampil **Disematkan** (kini selalu 5, sisanya di balik **Tampilkan n
lainnya**) dan aksi **Hapus** notifikasi. Ditambah 0060: daftar perubahan task yang punya **Urungkan**.

Keputusan ini mengganti sebagian [0043](0043-komentar-follow-dan-mention-task.md) (pemulihan follow
lewat urungkan). Aturan follow, unfollow, dan `muted_at` di 0043 tetap berlaku.

## Konteks

Panel Work dan halaman Kotak masuk ([0051](0051-blok-work-dan-kotak-masuk.md)) butuh empat perilaku
pribadi yang dibuktikan di prototipe ruang Work dan disetujui pemilik produk:

- pin task dan project agar cepat dibuka;
- berhenti mengikuti task dari Kotak masuk tanpa membuka task;
- menunda task sampai waktu tertentu;
- mengurungkan perubahan task dan aksi Kotak masuk.

Sebelum keputusan ini, satu-satunya urungkan pada task adalah hapus item checklist, dan unfollow hanya lewat tombol
**Berhenti ikuti** di bagian **Komentar** ([0043](0043-komentar-follow-dan-mention-task.md)).

## Keputusan

### Sematkan

- Yang bisa disematkan: task dan project. Sub-tugas tidak bisa disematkan.
- Pin bersifat pribadi dengan kunci unik (tenant, user, jenis, item). Menyematkan item yang sudah
  disematkan tidak membuat duplikat.
- Pin menyimpan divisi item, dan daftar pin hanya memuat divisi aktif. Server menolak pin untuk item
  divisi lain atau item yang tidak terbaca (`404`).
- Pin hanya menyimpan referensi dan posisi. Judul, status, dan nomor diambil dari item saat
  ditampilkan.
- Urutan memakai posisi pecahan, sehingga menyeret satu item cukup mengubah satu baris. Pin baru
  masuk ke bawah. Selama diseret, data dari server tidak menimpa urutan lokal.
- Batas tampil 5, 10, atau 20 (setelan bagian, bawaan 5). Sisanya ada di balik **Tampilkan n
  lainnya** yang bisa dibuka dan ditutup.
- Item yang dihapus atau tidak lagi terbaca tidak ditampilkan. Pinnya boleh dibersihkan saat dibaca
  atau oleh job retensi.
- **Sematkan**/**Lepas sematan** tersedia di sheet task, **Detail task**, menu project, dan klik kanan
  item di panel Work.
- Pin tidak memengaruhi anggota lain dan tidak diaudit.

### Berhenti ikuti & arsipkan

- **Berhenti ikuti & arsipkan** di Kotak masuk hanya tersedia pada task yang PIC-nya bukan pemirsa.
  Aksi ini berhenti mengikuti task lalu mengarsip barisnya.
- Aksi ini memakai follow dan unfollow [0043](0043-komentar-follow-dan-mention-task.md) (`muted_at`):
  pembaruan biasa berhenti datang, tetapi mention tetap sampai.
- Pada task yang punya sub-tugas, ada dua pilihan: hanya task ini, atau beserta semua sub-tugasnya.
- Urungkan memulihkan follow seperti sebelumnya, termasuk `muted_at`. Urungkan hanya tersedia untuk
  pilihan hanya task ini; pilihan beserta sub-tugas tidak bisa diurungkan.

### Tunda

- Tunda berlaku per task sampai waktu pilihan: 1 jam, 3 jam, 1 hari, 3 hari, 1 minggu, atau tanggal
  dan jam paling lama 1 tahun (366 hari).
- Pilihan 1 hari atau lebih mempertahankan jam saat ini, kecuali jam itu antara 22.00 dan 06.00, yang
  diubah menjadi 09.00. Zona waktunya zona waktu organisasi.
- Menunda task yang sudah ditunda mengganti waktunya.
- Notifikasi yang tiba selama ditunda ikut ditunda: tidak menambah angka belum dibaca dan tidak
  memicu sinyal notifikasi baru.
- Saat waktunya tiba, task kembali di atas Kotak masuk, belum dibaca.
- Tunda berakhir lebih awal hanya bila pemirsa di-mention langsung (mention massal tidak membangunkan)
  atau ditugaskan sebagai PIC. Notifikasi review (`reviewer_assigned`, `review_requested`) tidak
  mengakhiri tunda.
- Tunda bisa dipasang pada task mana pun yang terbaca, juga tanpa notifikasi aktif. Dalam hal itu
  dibuat pengingat mandiri: menunggu di tab **Ditunda** dan muncul di atas Kotak masuk saat waktunya
  tiba. Bila ada notifikasi aktif saat tunda dibuat, notifikasi itulah yang ditunda.
- Tunda diakhiri dengan **Kembalikan sekarang** atau **Batalkan penundaan**. Membatalkan pengingat
  mandiri menghapusnya tanpa masuk Kotak masuk; notifikasi nyata yang ikut ditunda tetap dikembalikan
  ke Kotak masuk.
- Arsip mengakhiri tunda. Membuka **Detail task** tidak menandai dibaca dan tidak mengakhiri tunda.
- Selama ditunda, **Detail task** menampilkan penanda kapan task kembali. Dari penanda itu pemirsa
  bisa mengubah waktu, mengembalikan sekarang, atau membatalkan.
- Bila tab **Ditunda** gagal dimuat, tampil **Coba lagi**; data yang sudah dimuat tetap tampil.
- Tunda bersifat pribadi: hanya mengubah Kotak masuk pemirsa. Tunda tidak diaudit.

### Urungkan aksi Kotak masuk

- Arsip, tunda, dan berhenti ikuti menampilkan toast **Urungkan** selama 10 detik.
- Urungkan arsip tidak mengubah status task.
- Urungkan berhenti ikuti memulihkan follow seperti sebelumnya.
- Urungkan tunda:
  - tunda baru: tunda dihapus tanpa masuk Kotak masuk;
  - ganti waktu: kembali ke waktu sebelumnya;
  - status baca dipulihkan seperti sebelum ditunda, tanpa mengubah notifikasi yang tiba selama
    ditunda.
- **Hapus** notifikasi tidak bisa diurungkan.

### Urungkan perubahan task

- Toast **Urungkan** tampil selama 8 detik setelah pindah status, seret di papan, ubah PIC, ubah
  prioritas, atau ubah project. [0060](0060-ubah-task-langsung-dan-review-di-detail-task.md) menambah ubah
  reviewer, tanggal mulai, tenggat, dan KPI.
- Urungkan menjalankan mutasi kebalikan yang tercatat normal di audit.
- Pindah keluar dari Dalam review menarik review
  ([0048](0048-papan-task-bebas-dan-review-tidak-menahan.md)), jadi mengurungkan pindah ke Dalam
  review meninggalkan review berstatus **Ditarik**.
- Toast setelah pindah ke Dalam review memuat **Urungkan** dan **Tambah catatan**; keduanya
  ditawarkan, Urungkan tidak menggantikan Tambah catatan.
- Bila task sudah diubah orang lain (`If-Match` gagal), urungkan dibatalkan dengan pesan dan tidak
  menimpa perubahan itu.

## Konsekuensi

- Pin, tunda, dan berhenti ikuti adalah status pribadi dan tidak diaudit, sama seperti tandai dibaca
  di [0042](0042-notifikasi-in-app.md) dan unfollow di
  [0043](0043-komentar-follow-dan-mention-task.md). Semua query menyaring `user_id` dari sesi;
  pin atau tunda user lain dijawab `404`.
- Bentuk implementasi menurut rencana
  ([Rencana implementasi workspace dan Work](../plans/implementasi-workspace-dan-work.md), langkah 9,
  11, 14, dan 15):
  - `work_pins (tenant_id, division_id, user_id, item_type, item_id, position, created_at)` dengan
    unik `(tenant_id, user_id, item_type, item_id)`; `GET /me/pins?division_id=`,
    `POST /me/pins` (`Idempotency-Key`), `DELETE /me/pins/{id}`, dan `PUT /me/pins/order`; daftar
    dibaca dengan satu join yang membuang item terhapus atau tidak terbaca;
  - `POST /me/notifications/unfollow-archive` (`subject_id`, `include_subtasks`,
    `Idempotency-Key`);
  - `task_snoozes (tenant_id, division_id, user_id, task_id, until, created_at, read_state_before)`
    dengan unik `(tenant_id, user_id, task_id)` dan `notifications.snoozed_until`;
    `PUT /me/snoozes/{task_id}` (`Idempotency-Key`), `POST /me/snoozes/{task_id}/return`,
    `DELETE /me/snoozes/{task_id}`, dan `GET /me/snoozes?division_id=`;
  - job pembangun tunda lewat `recurring_tick`; `collab_notify` membangunkan tunda pada `mentioned`
    langsung dan `task_assigned`; lock per user dan task antara tunda dan notifikasi baru;
  - urungkan perubahan task hanya di web: `POST /tasks/{id}/move` ke status dan posisi asal, atau
    `PATCH`, keduanya dengan `If-Match` dari respons perubahan; `412` membatalkan urungkan. `If-Match`
    pada `POST /tasks/{id}/move` opsional: tanpa header itu pindah tidak dicek versinya. Urungkan
    project atau KPI memakai `undo_context_change`
    ([0060](0060-ubah-task-langsung-dan-review-di-detail-task.md#rincian-teknis));
- Tunda adalah langkah paling rumit: zona waktu, aturan 22.00–06.00, perebutan dengan notifikasi
  baru, dan pengingat mandiri.

## Alternatif yang ditolak

- **Sematkan di menu kartu task**: kartu papan tidak punya tombol ⋯ ([0056](0056-papan-dan-kartu.md)), jadi pin tidak
  tersedia dari kartu.
- **Tombol ⋯ di setiap baris Disematkan** (tambahan prototipe #3): dibuang pemilik; **Lepas
  sematan** tetap dari klik kanan dan dari Detail task atau menu project.
- **Buka di tab baru di menu klik kanan item panel Work** (tambahan prototipe #4): dibuang pemilik;
  menu klik kanan panel hanya berisi **Sematkan**/**Lepas sematan**.
