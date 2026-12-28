# 0051. Blok Work dan Kotak masuk

Status: Diterima, diganti sebagian oleh [0058](0058-dua-belas-pemangkasan-fitur.md) dan
[0061](0061-informasi-tampil-hanya-bila-berguna.md)

Bagian yang diganti oleh 0058:

- panel Work: setelan bagian **Tugas** dan **Proyek**, **Tampilkan jumlah**, baris **Tanpa proyek**, dan
  baris yang bisa dibuka menjadi daftar task, termasuk `GET /tasks/count`. Ketiga view selalu tampil,
  dan proyek diurutkan menurut nama sampai user menyeretnya;
- Kotak masuk: ikon aksi saat hover, menu klik kanan, filter, **Hapus**, **Arsipkan yang sudah
  dibaca**, dan **Arsipkan tugas selesai**. Semua aksi baris ada di menu ⋯.

Bagian yang diganti oleh 0061: baris Kotak masuk di panel Work tidak menampilkan waktu relatif.

Keputusan ini mengganti sebagian [0040](0040-halaman-tugas-papan-tim.md) (tombol tekan **Ditugaskan
ke saya** menjadi view, dan filter Divisi di Tugas hilang karena hanya ada satu divisi aktif) dan
[0042](0042-notifikasi-in-app.md) (status notifikasi dan cara angka belum dibaca dihitung). Bagian
lain kedua ADR itu tetap berlaku.

## Konteks

Panel Work tampil di Tugas, Kotak masuk, dan Proyek ([0050](0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md)). Isinya dibuktikan di prototipe ruang
Work, dengan perilaku per butir di spesifikasi Work yang sudah disetujui pemilik produk.

Sebelum keputusan ini:

- Tugas punya tombol tekan **Ditugaskan ke saya** (`?pic=`) dan filter Divisi untuk pemirsa yang
  membaca lebih dari satu divisi ([0040](0040-halaman-tugas-papan-tim.md)). Dengan satu divisi aktif
  per request ([0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)), filter Divisi
  tidak lagi punya arti.
- Kotak masuk hanya mengenal dibaca dan belum dibaca, dengan **Tandai dibaca** per grup dan tandai
  semua dibaca ([0042](0042-notifikasi-in-app.md)). Notifikasi dari beberapa divisi tercampur.

## Keputusan

### Bagian panel Work

- Panel Work milik divisi aktif. Saat divisi diganti, semua bagian memuat ulang untuk divisi itu, dan
  data divisi lain tidak tampil.
- Urutan bagian tetap: **Disematkan**, **Kotak masuk**, **Tugas**, **Proyek**. **Disematkan** tidak
  tampil bila tidak ada pin, sehingga **Kotak masuk** menjadi bagian pertama. Perilaku
  **Disematkan** diatur di [0052](0052-sematkan-ikuti-tunda-dan-urungkan.md).
- Setiap bagian bisa diciutkan. State ciut disimpan per perangkat per divisi.
- Bagian yang punya setelan menampilkan tombol setelan di header saat hover atau fokus. Bagian
  **Kotak masuk** di panel tidak punya setelan.
- Item yang sedang dibuka disorot di satu tempat saja, yaitu tempat ia diklik:
  - bila dibuka dengan cara lain (tautan, URL), sorotan jatuh ke pin bila ada; selain itu ke daftar
    pertama yang memuat item itu;
  - selama halaman baru dimuat, sorotan lama dipertahankan sampai route tiba di item yang diklik;
  - klik yang membuka tab baru (Ctrl/Cmd-klik, klik tengah) tidak mengubah sorotan.

### Tugas: view bawaan

- Bagian **Tugas** berisi tiga view bawaan dengan urutan tetap: **Semua tugas**, **Ditugaskan ke
  saya**, dan **Diikuti**.
- **Ditugaskan ke saya** adalah **Semua tugas** dengan kondisi tetap PIC = pemirsa. Setiap PIC
  dihitung, bukan hanya PIC utama, sama dengan filter `?pic=` sekarang.
- **Diikuti** adalah **Semua tugas** dengan kondisi tetap pemirsa adalah pengikut aktif (tidak
  `muted`).
- Kondisi tetap tidak bisa dihapus atau diperluas lewat filter; filter lain boleh mempersempit.
- Sub-tugas tidak termasuk di view mana pun.
- Tombol tekan **Ditugaskan ke saya** di baris filter Tugas dihapus dan digantikan view ini.
- Setelan bagian menyalakan atau mematikan tampilan setiap view di panel. Setelan ini pribadi dan
  disimpan per perangkat per divisi.
- Setelan **Tampilkan jumlah** (bawaan mati) menampilkan angka di samping setiap view, yaitu jumlah
  task yang akan dimuat baris itu bila dibuka, mengikuti setelan daftar di bawah.

### Proyek

- Bagian **Proyek** memuat project divisi aktif. Filter status bawaan: project aktif.
- Setelan bagian (bawaan dalam kurung):
  - urutan: manual (bawaan), nama, terakhir diperbarui, dibuat;
  - filter status (project aktif);
  - **Hanya proyek saya**: pemirsa adalah PIC project (mati);
  - **Tampilkan jumlah** (mati);
  - baris **Tanpa proyek** untuk task tanpa project (nyala).
- Urutan manual bersifat pribadi dan disimpan per perangkat per divisi. Project baru, atau yang belum
  ada di urutan tersimpan, masuk ke bawah. Project yang sudah hilang diabaikan tanpa error.
- Judul bagian membuka halaman Proyek; **+** membuat project baru.
- Project yang sedang dibuka tetap tampil walau tersaring keluar oleh setelan.

### Baris yang bisa dibuka menjadi daftar task

- View bawaan, project, dan **Tanpa proyek** bisa dibuka menjadi daftar task. State buka disimpan per
  perangkat per divisi.
- Isinya task dari sumber itu, tanpa sub-tugas, dengan setelan bagian:
  - urutan: terakhir diperbarui (bawaan, terbaru dulu), dibuat, prioritas, status, judul, atau
    tenggat;
  - status tersembunyi: bawaan Selesai dan Ditolak;
  - PIC: siapa saja atau saya.
- Halaman pertama memuat 5 task; **Muat lainnya** menambah 10.
- Task yang sedang dibuka selalu tampil di sumber terbuka tempat ia berada, walau di luar halaman yang
  sudah dimuat.
- Bila semua status disembunyikan, baris tidak memuat apa pun dan tidak mengirim request.

### Kotak masuk di panel

- Bagian **Kotak masuk** di panel hanya berisi:
  - judul **Kotak masuk** dengan angka belum dibaca; klik judul membuka `/inbox`;
  - paling banyak 5 baris aktif terbaru;
  - tautan **Lihat semua** ke `/inbox`.
- Baris berisi titik belum dibaca, nomor dan judul task (atau nama subjek), dan waktu relatif. Klik
  baris sama dengan **Buka**.
- Di panel tidak ada tab, filter, aksi massal, setelan, menu klik kanan, tunda, arsip, maupun teks
  kosong. Tab, filter, aksi massal, menu, tunda, dan arsip hanya ada di halaman `/inbox`.

### Notifikasi per divisi aktif

- Kotak masuk, angka belum dibaca, dan halaman `/inbox` hanya memuat notifikasi divisi aktif:
  notifikasi bersubjek task, KPI, dan digest divisi milik divisi itu. Digest organisasi untuk manager
  tampil di semua divisi.
- Angka di panel dan di `/inbox` sama.

### Model Kotak masuk

- Satu baris adalah satu subjek. Subjek adalah task, KPI, divisi, atau organisasi
  ([0047](0047-digest-feedback-bukti-wajib-dan-pengikut.md)). Semua notifikasi pada subjek yang sama
  digabung menjadi satu baris yang menampilkan notifikasi terbaru.
- Setiap notifikasi berstatus **aktif**, **diarsipkan**, atau **ditunda**, dan terpisah dari itu
  **dibaca** atau **belum dibaca**. Sebuah baris aktif bila subjeknya punya notifikasi aktif.
- Tab **Kotak masuk** diurutkan terbaru dulu, menurut waktu notifikasi tiba atau kembali dari tunda
  atau arsip.
- Pelaku tetap tidak pernah menerima notifikasi atas tindakannya sendiri
  ([0042](0042-notifikasi-in-app.md)).
- Angka belum dibaca adalah jumlah subjek aktif yang belum dibaca, tanpa yang ditunda atau
  diarsipkan. Angka ini selalu tampil bila lebih dari nol; tidak ada setelan untuk
  menyembunyikannya.

### Halaman Kotak masuk: tab dan baris

- `/inbox` punya tiga tab: **Kotak masuk**, **Ditunda**, dan **Diarsipkan**. Hanya tab yang terbuka
  berlabel; dua lainnya tampil sebagai ikon dengan tooltip.
- Halaman dibuka di tab terakhir yang dipakai. Tab disimpan per perangkat per divisi
  (tambahan prototipe #13).
- Tab **Ditunda** memuat subjek yang sedang ditunda, yang paling cepat kembali di atas. Setiap baris
  punya **Kembalikan sekarang**. Perilaku tunda diatur di [0052](0052-sematkan-ikuti-tunda-dan-urungkan.md).
- Dari produksi: setiap tab dimuat per halaman 30 subjek dengan cursor pagination dan tombol **Muat
  lainnya** (`LoadMoreButton` di `web/src/shared/data-table/load-more.tsx`), sama seperti `/inbox`
  sekarang.
- Notifikasi yang diarsipkan mempertahankan status bacanya.
Baris dan aksinya dari prototipe yang disetujui pemilik. Bagian ini menggantikan spesifikasi Work
2.3.9, 2.3.11, dan 2.3.12 bila berbeda: tidak ada mode ringkas, batas tampil, maupun kartu hover.

- Baris berisi ikon status task (atau ikon jenis untuk subjek selain task), nomor dan judul task (atau
  nama subjek), baris kedua siapa melakukan apa, waktu relatif, dan titik bila belum dibaca. Judul
  tebal bila belum dibaca. Bila subjek punya lebih dari satu notifikasi, baris kedua diakhiri
  "· n lainnya".
- Baris yang kembali dari tunda menampilkan "Penundaan selesai · n pembaruan" di baris kedua, dengan
  n jumlah notifikasi yang tiba selama ditunda.
- Di tab **Ditunda**, waktu diganti "Kembali" dengan tanggal dan jam kembali, dan baris kedua
  pengingat mandiri berbunyi "Pengingat".
- Hover atau fokus baris mengganti waktu dan titik dengan ikon aksi bertooltip (tambahan prototipe
  #9):
  - tab **Kotak masuk**: **Tandai dibaca**/**Tandai belum dibaca**, **Tunda** (hanya subjek task),
    dan **Arsipkan**;
  - tab **Ditunda**: **Kembalikan sekarang**, **Ubah waktu tunda**, dan **Batalkan penundaan**;
  - tab **Diarsipkan**: **Kembalikan**.
- Setiap baris punya tombol ⋯. Di layar 768 px ke atas, ikon aksi dan ⋯ tampil saat hover atau fokus;
  di bawahnya ikon aksi tidak tampil dan ⋯ selalu tampil (tambahan prototipe #9).
- Klik kanan baris membuka menu: **Buka di tab baru**, **Tandai dibaca**/**Tandai belum dibaca**,
  **Arsipkan** (atau **Kembalikan** di tab **Diarsipkan**), **Berhenti ikuti & arsipkan**, dan
  **Hapus**.
- Menu ⋯ baris berisi item yang sama dengan menu klik kanan, ditambah **Tunda** (**Ubah waktu
  tunda** di tab **Ditunda**) untuk subjek task di luar tab **Diarsipkan**, serta **Kembalikan
  sekarang** dan **Batalkan penundaan** di tab **Ditunda**.

### Halaman Kotak masuk: aksi

- **Buka** menandai subjek dibaca dan membuka **Detail task** (`?comment=` untuk notifikasi
  komentar). Baris tetap di daftar.
- **Tandai dibaca**, arsip, dan tunda berlaku untuk seluruh subjek (semua notifikasi aktifnya).
  **Tandai belum dibaca** hanya mengubah notifikasi terbaru.
- **Arsipkan** tidak mengubah task. Notifikasi baru pada subjek yang diarsipkan membuat barisnya aktif
  lagi.
- **Kembalikan** dari arsip memulihkan notifikasi persis seperti sebelumnya, termasuk status bacanya,
  dan waktunya dihitung dari saat kembali.
- **Hapus** notifikasi lewat klik kanan atau menu ⋯ baris, tanpa urungkan.
- **Berhenti ikuti & arsipkan** dan urungkan untuk aksi Kotak masuk diatur di [0052](0052-sematkan-ikuti-tunda-dan-urungkan.md).

### Aksi massal

- Menu ⋯ di tab **Kotak masuk** berisi:
  - **Tandai semua dibaca**;
  - **Arsipkan yang sudah dibaca**: subjek yang notifikasi terbarunya sudah dibaca;
  - **Arsipkan tugas selesai**: task berstatus Selesai atau Ditolak;
  - **Arsipkan semua**, dengan konfirmasi.
- Semua aksi massal melewati subjek yang ditunda, kecuali **Arsipkan tugas selesai**: aksi itu juga
  mengarsip subjek yang ditunda dan mengakhiri tundanya.
- Aksi massal tidak memakai filter yang sedang aktif di klien.

### Filter

- Tab **Kotak masuk** dan **Diarsipkan** bisa disaring menurut jenis notifikasi, waktu diterima,
  pelaku, serta status dan prioritas task. Filter berlaku di server, termasuk ke seluruh arsip.
- Bila ada filter aktif, header menampilkan tombol filter dengan jumlahnya dan **Hapus filter**.

### Batas dan retensi

- Kotak masuk aktif dibatasi 2.000 notifikasi per user per divisi. Notifikasi yang lebih lama diarsip
  otomatis di latar, sudah dibaca atau belum. Notifikasi yang ditunda tidak dihitung.
- Retensi hapus 90 dan 180 hari dari [0042](0042-notifikasi-in-app.md) tetap berlaku.

### Tanpa setelan Kotak masuk

- Kotak masuk tidak punya setelan, baik di panel maupun di `/inbox`. Setelan jumlah baris, baris
  ringkas, angka belum dibaca, dan badge belum dibaca di Work (spesifikasi Work 2.3.33) dihapus
  pemilik.

## Konsekuensi

- Tugas tidak lagi punya tombol tekan **Ditugaskan ke saya** dan filter Divisi.
- Status pribadi (dibaca, belum dibaca, arsip notifikasi, setelan panel) tidak diaudit, sama seperti
  tandai dibaca di [0042](0042-notifikasi-in-app.md). Semua pernyataan menyaring penerima dari sesi
  dan divisi lingkup request.
- Bentuk implementasi menurut rencana
  ([Rencana implementasi workspace dan Work](../plans/implementasi-workspace-dan-work.md), langkah 1,
  2, 3, 4, 8, 10, dan 14):
  - view bawaan lewat parameter route `/tasks`; **Diikuti** lewat `GET /tasks?followed=true` yang
    join `task_followers` untuk user sesi dengan `muted_at IS NULL`;
  - `GET /tasks` menerima `sort` dan `limit`, dan `GET /tasks/count` memakai filter yang sama;
  - `GET /projects?division_id=&status=&mine=&sort=&limit=` dengan field ringkas;
  - `GET /me/notifications?division_id=&limit=&cursor=&state=active|archived` dengan filter `kind`,
    `received`, `actor_id`, `task_status`, dan `task_priority`, serta
    `GET /me/notifications/unread-count?division_id=`;
  - `POST /me/notifications/unread`, `/archive`, `/unarchive`, `/bulk` (`read`, `archive_read`,
    `archive_closed`, `archive_all`, dengan `Idempotency-Key`), dan
    `DELETE /me/notifications/{id}`;
  - `notifications.division_id`, `notifications.archived_at`, dan `notifications.returned_at`;
  - aksi massal berjalan per batch di job River bila melebihi satu batch, dan job pemangkas menjaga
    batas 2.000;
  - panel, item rail **Kotak masuk**, dan `/inbox` berbagi cache dan diperbarui lewat SSE `inbox.changed`
    ([0041](0041-pembaruan-langsung-lewat-sse.md)) tanpa polling.
- Baris yang bisa dibuka mengirim satu request per baris terbuka dan satu hitungan per baris
  terlihat. Hitungan dibatasi pada baris yang terlihat.

## Alternatif yang ditolak

- **Angka di tab Ditunda** (tambahan prototipe #12): dibuang pemilik.
- **Cuplikan komentar di baris Kotak masuk** (tambahan prototipe #14): dibuang pemilik.
- **Kartu hover, batas tampil, dan mode ringkas di `/inbox`** (spesifikasi Work 2.3.9, 2.3.11,
  2.3.12): diganti baris prototipe yang disetujui pemilik.
- **Setelan Kotak masuk** (spesifikasi Work 2.3.33): dihapus pemilik.
- **Teks kosong di bagian Kotak masuk panel** (tambahan prototipe #17): dibuang pemilik.
