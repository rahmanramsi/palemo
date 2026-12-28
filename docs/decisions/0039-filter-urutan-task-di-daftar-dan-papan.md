# 0039. Filter dan urutan task yang sama di daftar dan papan

Status: Diterima, diganti sebagian oleh [0040](0040-halaman-tugas-papan-tim.md) dan [0056](0056-papan-dan-kartu.md)

Keputusan ini melengkapi [0034](0034-papan-task-sebagai-tampilan-daftar-task.md) dan
[0038](0038-papan-task-kartu-cepat-label-kolom-kustom-arsip.md). Riset pendukungnya ada di
[Riset filter task](../../web/research/task-filters.md).

## Konteks

Layar task punya kontrol saring yang berbeda di tiap tampilan:

- **Pekerjaan saya** tampilan Daftar punya **Tenggat** dan **Cari**. Tampilan Papan hanya punya
  filter label dan **Arsip**, jadi Tenggat dan Cari hilang saat user pindah ke Papan.
- Detail project tampilan Daftar punya **Cari** (hanya di **Lihat semua**) dan filter label. Tampilan
  Papan punya filter label di toolbar papan.
- Tidak ada filter "tanpa PIC", filter tenggat di papan, atau urutan daftar selain urutan bawaan.

Pemilik produk menilai UI sudah terlalu penuh, jadi filter tambahan tidak boleh menambah kontrol
tingkat pertama (lihat [Riset kejelasan](../../web/research/ux-clarity-principles.md), aturan K1, K2,
dan T3). Peran Staff diprioritaskan: Pekerjaan saya dan detail project yang dilihat Staff.

Batasan yang tetap berlaku: filter dijalankan di server, pembacaan dibatasi halaman, isolasi tenant
dan RLS, otorisasi di backend, dan kontrak API yang hanya berubah secara aditif.

## Keputusan

### Satu pola filter untuk semua layar task

- Baris filter berisi pilihan **Daftar/Papan**, **Cari**, dan satu tombol **Filter**. Pekerjaan saya
  juga menampilkan **Tenggat**, karena pilihan ini dipakai setiap hari (aturan K3).
- **Filter** membuka popover berisi field yang relevan untuk layar itu. Setiap perubahan langsung
  berlaku. Filter aktif tampil sebagai chip yang bisa dihapus, ditambah **Hapus semua**. Tombol
  **Filter** menampilkan jumlah filter aktif.
- Semua nilai filter disimpan di URL dan dibawa saat user pindah antara Daftar dan Papan.
- **Ditolak** (tampilkan kolom Ditolak) pindah ke toolbar papan, di samping **Arsip**, karena hanya
  berlaku di papan.

| Layar | Field di panel Filter | Hanya di Daftar |
|---|---|---|
| Pekerjaan saya | Label, Project | — |
| Detail project | PIC (Saya, Tanpa PIC, anggota project), Tenggat, Label | Status, Urutkan |

### Tenggat di Pekerjaan saya

- `due` di URL kini opsional. Tanpa `due`, Daftar memakai **Hari ini** (perilaku lama) dan Papan
  menampilkan semua kartu. Pilihan yang dibuat user (`?due=…`) berlaku di kedua tampilan.
- Di Papan, **Hari ini**, **Terlambat**, dan **Minggu ini** menyaring kartu menurut tenggat.
  **Semua terbuka** tidak menyaring. **Selesai atau ditolak** hanya menampilkan kolom Selesai dan
  Ditolak.
- Tautan ke Pekerjaan saya (beranda Staff, breadcrumb detail task, setelah hapus task) tidak lagi
  menulis `due=today`, supaya Papan tidak ikut tersaring tanpa pilihan user.

### Urutan daftar

- Daftar task project punya **Urutkan**: Urutan project (bawaan), Tanggal tenggat, Terbaru, dan
  Judul. Papan selalu memakai urutan kartu, karena urutan lain akan mematikan seret-lepas.
- Pekerjaan saya tidak punya **Urutkan**. Daftarnya dikelompokkan menurut tenggat, dan urutan lain
  akan memecah kelompok itu.

### API

Perubahan aditif pada `GET /tasks`:

- `unassigned=true`: hanya task tanpa PIC. Dengan `assignee_id` → `400 invalid_parameter`.
- `due=today|overdue|week|none`: jendela tenggat di zona waktu organisasi. `overdue` hanya task
  terbuka. Dengan `overdue=true` → `400 invalid_parameter`.
- `sort` menerima `due`, `newest`, dan `title` selain `board`.
- `open=true` kini boleh digabung dengan `project_id`. Sebelumnya kombinasi ini `400`.

Perubahan aditif pada `GET /me/tasks`: `project_id` membatasi ke task saya di project itu.

Semua parameter baru masuk ke set filter cursor. Query baru (`db/queries/task_filters.sql`)
memakai pola filter yang sama dengan query papan, selalu dengan `tenant_id`, divisi yang boleh
dibaca, dan `LIMIT`. Cursor urutan judul hanya menyimpan id task; nilai urutnya dibaca ulang dari
task yang masih terlihat oleh pemanggil, jadi cursor buatan tidak bisa dipakai untuk menebak judul
task di divisi lain. Migrasi `000047` menambah index `(tenant_id, division_id, created_at DESC, id
DESC)` dan `(tenant_id, division_id, lower(title), id)` untuk urutan Terbaru dan Judul per divisi.

## Konsekuensi

- Staff bisa menyaring Papan Pekerjaan saya menurut tenggat, judul, label, dan project, dan
  filternya tetap saat pindah tampilan.
- Toolbar tingkat pertama tidak bertambah: filter baru masuk ke satu popover.
- Pilihan **Project** di Pekerjaan saya memuat paling banyak 100 project pertama menurut nama.
  Organisasi dengan lebih banyak project perlu pemilih dengan pencarian server.
- Satu nilai per filter. Riset menunjukkan aplikasi pembanding mengizinkan beberapa nilai per filter
  (OR di dalam filter); ini ditunda karena butuh parameter larik di API.
- Tampilan tersimpan, pengelompokan kustom, filter prioritas, dan jumlah per opsi ditunda.
- **Urutkan** ada di panel Filter, bukan di header kolom seperti saran riset. Urutan Terbaru tidak
  punya kolom, dan di ponsel daftar tampil sebagai kartu tanpa header.
- Daftar task project tetap menampilkan semua status secara bawaan. Menyembunyikan Selesai dan
  Ditolak secara bawaan (saran riset) mengubah perilaku yang dipakai journey project, jadi ditunda.
- **Task** divisi (Supervisor, Manager) belum memakai pola ini. Layar itu hanya disesuaikan agar
  filter label tetap tampil di Daftar dan Papan.
