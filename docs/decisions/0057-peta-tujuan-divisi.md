# 0057. Peta tujuan divisi

Status: Diterima, diganti sebagian oleh [0065](0065-halaman-divisi-berpusat-pada-misi.md) dan
[0088](0088-ruang-strategi.md)

Bagian yang diganti 0088: arah peta, letaknya di halaman Divisi, dan cara menggesernya. Peta kini tab di **Tujuan** dan
tersusun dari atas ke bawah, tanpa React Flow.

Bagian yang diganti 0065: grup misi di **Daftar** tidak lagi bisa dilipat, dan state lipatnya tidak lagi
disimpan.

## Konteks

Halaman **Divisi** menampilkan objective dalam satu daftar yang dikelompokkan per **Misi**, tanpa
lipat. Struktur kerja divisi adalah **Visi** → **Misi** → **Objective** → KPI
([0016](0016-struktur-kerja-divisi-objective-kpi-task.md)).

Peta menampilkan struktur itu, di samping daftar yang sudah ada. Peta
memakai data dan dialog tambah yang sudah ada. Isolasi divisi
([0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)) dan otorisasi di backend tetap
berlaku.

## Keputusan

### Daftar dan Peta

- Halaman **Divisi** punya pilihan **Daftar** / **Peta**.
- **Daftar** adalah daftar objective yang dikelompokkan per misi. Grup misi bisa dilipat dan dibuka,
  dan state lipatnya disimpan per perangkat.

### Isi peta

- Peta menampilkan **Visi** → **Misi** → **Objective** → KPI divisi aktif untuk tahun terpilih.
- Isi simpul memakai data yang sudah ada: nama, capaian, dan penanda risiko.
- Klik objective membuka detail objective.
- Setiap simpul yang punya anak bisa dilipat dan dibuka. State lipat tidak disimpan per perangkat.
- Peta terbuka dengan **Visi**, **Misi**, dan **Objective** terlihat, dan KPI terlipat. Bila tahun itu punya lebih dari
  12 objective, misi juga terlipat.

### Lipat dan buka

- Bagian atas induk sejajar dengan bagian atas anak pertamanya, jadi induk dan anak pertama selalu
  berdekatan. Tinggi simpul mengikuti isinya.
- Tombol lipat ada di tepi kanan simpul, di pangkal garis ke anak. Saat terlipat tombol menampilkan
  jumlah anak langsung yang tersembunyi; saat terbuka tombol menampilkan tanda minus.
- Membuka simpul menggeser peta sesedikit mungkin sampai anak-anak pertama terlihat. Bila lebar layar
  tidak cukup untuk induk dan anak sekaligus, seperti di ponsel, anak pertama tampil utuh dan tombol
  lipat induk tetap terlihat. Melipat tidak menggeser peta.
- Simpul dan garis bergerak sekitar 200 ms, tanpa gerakan saat `prefers-reduced-motion` aktif.
- Misi yang ditambahkan saat **Visi** terlipat membuka **Visi**. Menambah objective pindah ke halaman
  lain; saat kembali, peta terbuka dengan lipatan awal.
- Setelah KPI ditambahkan dari peta, user kembali ke peta divisi dan tahun yang sama dengan
  objective-nya terbuka dan KPI baru terlihat (2026-12-23). Ini berlaku sekali;
  setelah muat ulang atau Kembali, peta terbuka dengan lipatan awal.

### Menambah dari peta

- Dari peta bisa menambah misi (dari **Visi**), objective (dari **Misi**), dan KPI (dari
  **Objective**).
- Misi dan objective ditambah lewat dialog tambah yang sudah ada, dengan induk terisi.
- KPI ditambah lewat halaman buat KPI yang sudah ada (`/objectives/$objectiveId/kpis/new`), dengan
  objective induk terisi, karena di produksi pembuatan KPI adalah halaman, bukan dialog.
- Aksi tambah hanya tampil untuk user yang berhak membuat item itu.

### Pustaka dan tampilan

- Peta memakai React Flow (`@xyflow/react`, lisensi MIT) yang dimuat lazy.
- Tombol zoom tidak menutupi simpul.
- Di ponsel, peta langsung terbuka dalam ukuran terbaca dan digeser untuk melihat sisanya.

### Halaman Divisi

- Baris angka di bawah judul **Divisi** dihapus.
- Aktivitas divisi tetap di drawer kanan (`?activity=`).

## Konsekuensi

- Dependency baru wajib diverifikasi dengan build produksi dan ukuran chunk.
- Bentuk implementasi menurut rencana:
  - `@xyflow/react` dimuat di chunk sendiri, dan bundle awal naik kurang dari 30 kB gzip;
  - data peta berasal dari `GET /objectives?division_id=&year=` dan KPI yang sudah ada, tanpa
    endpoint baru. Bila peta butuh lebih dari satu request per objective, daftar objective mendapat
    field ringkas agar tetap satu request;
  - tombol tambah mengikuti `permissions` dari API;
  - halaman Divisi tidak lagi memanggil `useDivisionActionFacts()`.
- State lipat simpul hilang saat halaman ditinggalkan.

## Alternatif yang ditolak

- **State lipat simpul peta disimpan per perangkat**: dibuang.
