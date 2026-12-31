# 0040. Halaman Tugas sebagai papan tim

Status: Diterima, diganti sebagian oleh [0050](0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md), [0051](0051-blok-work-dan-kotak-masuk.md), [0056](0056-papan-dan-kartu.md), [0058](0058-dua-belas-pemangkasan-fitur.md), [0081](0081-bilah-samping-daftar-dan-pembaca.md), dan [0090](0090-timeline-proyek.md)

Bagian yang diganti 0081: Tugas hanya papan. **Papan** tetap bawaan, dan **Daftar** menjadi tampilan kedua.

Bagian yang diganti 0090: Detail project hanya punya **Daftar** dan **Papan**. **Timeline** menjadi tampilan ketiga.

Bagian yang diganti 0058: Divisi › Task yang tetap memakai Daftar (halamannya dihapus) dan tab ruang
kerja. Daftar dengan **Status** dan **Urutkan** tetap ada di Detail project.

Keputusan ini mengganti sebagian [0034](0034-papan-task-sebagai-tampilan-daftar-task.md),
[0035](0035-kpi-saya-halaman-sendiri-dan-daftar-task-satu-kolom.md), dan
[0039](0039-filter-urutan-task-di-daftar-dan-papan.md). Bagian yang diganti tercantum di bawah
**Yang diganti**.

## Konteks

Halaman **Pekerjaan saya** (`/my-work`) hanya memuat task yang PIC-nya pemirsa, dengan dua
tampilan: Daftar (dikelompokkan menurut tenggat) dan Papan. Staff juga perlu melihat task rekan
satu timnya untuk tahu siapa mengerjakan apa, seperti papan Trello yang dipakai bersama. Nama
"Pekerjaan saya" tidak lagi cocok dengan isi seperti itu, dan dua tampilan untuk data yang sama
menggandakan kontrol.

Aturan baca task sudah memberi lingkup tim:

- Staff dan supervisor membaca task di divisi tempat mereka menjadi anggota atau supervisor.
  Manager dan admin membaca semua divisi ([0018](0018-pengerasan-api.md)).
- Anggota project selalu orang yang bisa ditugaskan ke divisi project itu: admin, manager, anggota
  tim divisi, atau supervisor divisi (`ProjectAssignableUsers`, [0023](0023-hak-akses-struktur-kerja.md)).
  Karena itu task project tempat seseorang menjadi anggota sudah termasuk task divisinya.

## Keputusan

- **Tugas** / **Tasks** di `/tasks` menggantikan Pekerjaan saya. Route ini indeks dari `/tasks/$taskId`
  (detail task), sama seperti `/projects` dan `/projects/$projectId`. `/my-work` dihapus tanpa
  pengalihan karena v2 belum punya data produksi.
- Navigasi: item **Tugas** menempati posisi Pekerjaan saya untuk staff (beranda dan item pertama),
  supervisor, dan manager. Admin tetap tanpa halaman ini.
- Isi: semua task yang boleh dibaca pemirsa, yaitu task lepas, task KPI, dan task project di
  divisinya. Datanya `GET /tasks?sort=board&status=…` tanpa `division_id`, `kpi_id`, atau
  `project_id`; API memakai predikat visibilitas yang sama dengan daftar task lain. Hak baca tidak
  diperluas dan API tidak mendapat lingkup baru.
- Hanya papan. Tidak ada tampilan Daftar dan tidak ada pilihan Daftar/Papan di halaman ini.
  Informasi yang dulu hanya ada di Daftar tetap tersedia:
  - tenggat: setiap kartu menampilkan tenggat dengan tanda terlambat, dan pilihan **Tenggat**
    (Terlambat, Hari ini, Minggu ini, Tanpa tenggat) menyaring semua kolom;
  - selesai dan ditolak: kolom Selesai, tombol **Ditolak**, dan **Arsip**;
  - pencarian judul: kotak **Cari** di baris filter.
- Baris filter: **Ditugaskan ke saya** (tombol tekan, `?pic=<id saya>`), **Tenggat**, **Cari**, dan
  tombol **Filter** dengan PIC, Label, Project, dan Divisi. Divisi hanya tampil bila pemirsa bisa
  membaca lebih dari satu divisi. Semua filter ada di URL dan ikut tersimpan di tab ruang kerja.
- Nilai awal: semua task tim, tanpa filter PIC. Riset filter
  ([Riset filter task](../../apps/web/research/task-filters.md)) menilai filter "hanya saya" wajib sebagai
  filter cepat, bukan sebagai nilai awal; Trello, Linear, dan Jira membuka papan tim tanpa filter
  orang. Karena itu **Ditugaskan ke saya** satu klik dari papan.
- Pengingat **KPI yang perlu diperbarui** tetap di atas papan. Tombol **Buat task** dan kartu cepat
  di kolom tetap ada. Kartu cepat memakai divisi yang dipilih di filter, atau divisi bawaan pemirsa.
- Setiap kolom memuat datanya sendiri, 50 kartu per halaman. Query key kolom adalah
  `[…getListTasksQueryKey(params), "board"]`, dengan `params` berisi lingkup, status atau kolom,
  dan filter. Pembaruan langsung bisa meng-invalidate semua kolom dengan predikat akhiran `"board"`.
- `GET /me/tasks` dihapus karena tidak ada lagi pemanggilnya. Daftar task milik sendiri memakai
  `GET /tasks?assignee_id=`.
- Tab ruang kerja: route `/_app/tasks/` dan asal `tasks` ditambahkan; `/_app/my-work` dan asal
  `my-work` dihapus. Tab tersimpan dengan nilai lama dibuang saat dibaca.

### Yang tetap memakai Daftar

Detail project dan Divisi › Task tetap punya pilihan Daftar/Papan. Supervisor dan manager memakai
Daftar di sana untuk **Status** dan **Urutkan** (urutan project, tenggat, terbaru, judul), yang
tidak ada di papan karena urutan otomatis akan mematikan seret-lepas kartu.

### Yang diganti

- [0034](0034-papan-task-sebagai-tampilan-daftar-task.md): papan di Pekerjaan saya sebagai tampilan
  kedua daftar task. Halaman Tugas hanya punya papan.
- [0035](0035-kpi-saya-halaman-sendiri-dan-daftar-task-satu-kolom.md): Daftar satu kolom di Pekerjaan
  saya, posisi KPI saya "di bawah Pekerjaan saya" (kini di bawah Tugas), dan pengalihan
  `/my-work?kpi=&checkin=` ke `/my-kpis`.
- [0039](0039-filter-urutan-task-di-daftar-dan-papan.md): filter Pekerjaan saya dan nilai awal
  Tenggat Hari ini di Daftar.

## Konsekuensi

- Tautan, bookmark, dan tab lama ke `/my-work` berakhir di halaman tidak ditemukan.
- Manager membaca semua divisi, jadi papan Tugas manager memuat task seluruh organisasi. Filter
  Divisi mempersempitnya.
- Breadcrumb detail task lepas yang dibuka dari Tugas, atau yang PIC-nya pemirsa, adalah **Tugas**.
- Journey yang menyebut Pekerjaan saya diperbarui ke Tugas tanpa melonggarkan kriterianya.
