# 0035. KPI saya sebagai halaman sendiri dan daftar task satu kolom

Status: Diterima, diganti sebagian oleh [0040](0040-halaman-tugas-papan-tim.md), [0050](0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md), [0055](0055-sub-task-menggantikan-checklist.md), [0058](0058-dua-belas-pemangkasan-fitur.md), dan [0066](0066-kpi-saya-sebagai-lembar-isian.md)

Bagian yang diganti 0066: isi halaman KPI saya dan mode **Isi semua (n)**.

Bagian yang diganti 0058: catatan tentang tab **Halaman terbuka** dan `/me/workspace-tabs`.

## Konteks

Pekerjaan saya (`/my-work`) dulu memuat tiga bagian: **KPI yang perlu diperbarui**, daftar task, dan
**KPI saya {tahun}** di bawah daftar task. Dengan banyak task, bagian KPI saya berada sekitar 1.000 px
di bawah lipatan. Pilihan **Daftar**/**Papan** di atas halaman juga tampak berlaku untuk seluruh
halaman, padahal hanya mengatur task.

Tampilan **Daftar** berupa grid kartu dua sampai tiga kolom. Grid dibaca zig-zag, sehingga urutan
Terlambat → Hari ini → Nanti rusak, dan tenggat, sumber, serta status tidak sejajar antarkartu.
Asana My Tasks dan Linear My issues memakai satu baris per item dengan kolom sejajar.

## Keputusan

- **KPI saya** menjadi halaman sendiri di `/my-kpis`. Nama route mengikuti pola `/my-work`.
  - Isi: bagian **KPI yang perlu diperbarui** (termasuk mode **Isi semua (n)**) di paling atas, lalu
    bagian **KPI {tahun}** dengan pilihan **Tahun** (`?year=`, nilai awal tahun berjalan di zona waktu
    organisasi). Dialog realisasi tetap `?kpi=ID&checkin=new` dan `?checkin=all`.
  - Data: `GET /kpis?pic_id=me&needs_checkin=true&limit=50` dan `GET /kpis?pic_id=me&year=` dengan
    cursor (50 per halaman). Tidak ada request per KPI di daftar; mode Isi semua tetap memuat satu
    KPI sekaligus. API tidak berubah.
  - Navigasi: untuk staff, supervisor, dan manager, di sidebar tepat di bawah **Pekerjaan saya**.
    Bottom nav paling banyak 5 item termasuk **Lainnya**: staff mendapat **KPI saya** di bottom nav;
    supervisor dan manager mendapatkannya paling atas di sheet **Lainnya** (`moreOnPhone` di
    `src/app/navigation.ts`). Admin tidak mendapat halaman ini, sama seperti Pekerjaan saya.
  - Detail KPI yang dibuka dari KPI saya tetap di area KPI saya (nav aktif dan breadcrumb) bila
    pemirsa PIC KPI itu.
- **Pekerjaan saya** hanya berisi task. Bila ada KPI yang perlu diperbarui, satu baris pengingat
  tampil di atas pilihan Daftar/Papan: jumlah KPI sebagai tautan ke KPI saya, badge **Realisasi
  terlambat** bila ada, dan satu aksi, yaitu **Isi semua (n)** untuk dua periode atau lebih, atau
  **Isi realisasi** untuk tepat satu periode. Aksi membuka dialog di KPI saya, dan menutup dialog
  kembali ke Pekerjaan saya. Pengingat memakai request KPI yang perlu diperbarui yang sudah ada,
  jadi tidak menambah request.
- Tautan lama `/my-work?kpi=&checkin=` dialihkan ke `/my-kpis` dengan parameter yang sama.
- **Daftar** di Pekerjaan saya menjadi daftar satu kolom. Mulai `md`, setiap task satu baris dengan
  kolom Task (judul, checklist), Sumber (di bawah judul sampai `xl`), Tanggal tenggat, Status, dan
  PIC (hanya bila lebih dari satu). Di bawah `md`, baris menjadi kartu bertumpuk satu kolom. Setiap
  baris tetap `article` dengan judul sebagai heading. **Papan** tetap memakai kartu.

## Konsekuensi

- Pengingat di Pekerjaan saya tidak menampilkan galat bila daftar KPI yang perlu diperbarui gagal
  dimuat; galatnya tampil di KPI saya.
- `/my-kpis` belum ada di allowlist `/me/workspace-tabs`, jadi tabnya di **Halaman terbuka** hanya
  bertahan selama sesi. Menyimpannya butuh nilai enum baru di API.
- Journey yang menyentuh KPI saya (J-K3, J-K6, J-K8, J-V0, J-V4) membuka halaman itu lewat navigasi.
