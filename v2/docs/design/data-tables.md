# Tabel data

Semua daftar dengan pagination server memakai `DataTable` di `src/shared/data-table`. Contoh
pemakaian ada di [README `src/shared`](../../web/src/shared/README.md).

## Dasar teknis

| Hal | Keputusan | Sumber | Status |
|---|---|---|---|
| Komponen | `DataTable` dibangun di atas `Table` shadcn, tanpa TanStack Table. "Data Table" shadcn adalah panduan, bukan komponen, dan tidak mencontohkan pagination server. | [shadcn Data Table](https://ui.shadcn.com/docs/components/data-table) | V |
| Cursor | API mengembalikan `{items, next_cursor, prev_cursor}` (null bila habis). `?cursor=` untuk dua arah, `?limit=` 10, 25, atau 50. Endpoint daftar tidak mengembalikan `total`. | [Standar API REST](../decisions/0017-standar-api-rest.md) | Aturan proyek |
| Sort | Sort hanya di kolom yang punya indeks, karena cursor membutuhkan urutan stabil ditambah `id`. | — | Aturan proyek |


## State tabel di URL

- Search params divalidasi Zod di route (`validateSearch`): `cursor`, `limit` (bawaan 25), `sort`,
  `dir`, filter, dan `q`. Gunakan `listSearchSchema` dari `src/shared/lib/search.ts`.
- Nilai bawaan dibuang dari URL (`stripSearchParams`).
- Mengubah filter, sort, atau limit menghapus `cursor`, sehingga daftar kembali ke halaman pertama.
  Cursor yang ditolak API (`400 invalid_cursor`) juga mengembalikan ke halaman pertama.
- Pencarian teks memakai debounce 300 ms (rentang yang diizinkan `specs/05-security-performance-standards.md`: 200–350 ms) dan mengganti entri riwayat (bukan menambah). Request lama
  dibatalkan (`signal`).
- Di bawah `md`, hanya kotak pencarian dan tombol **Filter** yang tampil, sehingga daftar mulai
  di layar pertama. Tombol itu membuka filter lain di tempat.
- Semua tombol **Filter** menampilkan jumlah filter aktif seperti `TaskFilterButton`: `Badge` secondary
  dengan angka tabular di samping label, dan nama aksesibel yang menyebut jumlahnya.
- Di Divisi › Objective, filter **Misi** dan **Risiko** ada di satu tombol **Filter** (`FilterButton`) di
  semua lebar layar, dan pilihan **Tahun** ada di bar atas divisi.
- Semua tombol **Filter** memakai satu ikon, `SlidersHorizontalIcon` ([temuan UI #11](../plans/implementasi-workspace-dan-work.md#g5-k-perbaikan-konsistensi-ui)).
- Baris filter di atas daftar tidak punya label terlihat: setiap kontrol memakai `aria-label` dan
  nilai "Semua …", termasuk di Organisasi dan Pengguna ([temuan UI #12](../plans/implementasi-workspace-dan-work.md#g5-k-perbaikan-konsistensi-ui)). Pemilih **Tahun** juga tanpa label
  terlihat (`aria-label="Tahun"`), di Kinerja sama dengan di layar divisi ([temuan UI #13](../plans/implementasi-workspace-dan-work.md#g5-k-perbaikan-konsistensi-ui)).
- Sumber: [TanStack Router search params](https://tanstack.com/router/latest/docs/framework/react/guide/search-params) — V.

## Pagination cursor

- Semua `DataTable`, termasuk tampilan kartu di ponsel, memakai `CursorPagination`:
  - tombol **Sebelumnya** dan **Berikutnya**, masing-masing nonaktif bila `prev_cursor` atau
    `next_cursor` null;
  - pilihan **Baris per halaman** 10, 25, atau 50;
  - tanpa nomor halaman dan tanpa "Halaman X dari Y", kecuali endpoint menyediakan `total`.
- Pagination disembunyikan bila kedua cursor null.
- **Muat lagi** (`LoadMoreButton` + `useInfiniteQuery`) hanya dipakai untuk feed, bukan tabel:
  KPI di KPI saya, objective divisi, task KPI, aktivitas, dan log waktu. Cursor
  terakhir tidak masuk URL, jadi refresh kembali ke awal. Feed tidak memakai scroll tak berujung
  otomatis.
- Virtualisasi tidak diperlukan, karena satu halaman paling banyak 100 baris dari API dan 50 di UI.
  Pertimbangkan virtualisasi hanya bila daftar terlihat patah saat diuji dengan volume realistis.
  — P

## Struktur dan aksesibilitas tabel

| Aturan | Sumber | Status |
|---|---|---|
| `<table>` asli dengan `<caption>` (boleh `sr-only`), `th scope="col"`, dan kolom identitas sebagai `th scope="row"`. | WCAG 1.3.1 | V |
| Jangan memakai pola APG grid. Grid hanya untuk data yang bisa diedit atau dinavigasi per sel; tabel Palemo memakai tautan dan tombol biasa. | [APG grid](https://www.w3.org/WAI/ARIA/apg/patterns/grid/) | V |
| Kolom yang bisa di-sort: `<button>` di dalam `th` (`SortableHeader`). `aria-sort` hanya di kolom yang sedang di-sort. Ikon arah `aria-hidden`. Penjelasan cara sort ditulis di caption. | [APG sortable table](https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/) | V |
| Baris membuka detail lewat tautan asli (TanStack Router `Link`) di sel identitas. Bila seluruh baris perlu bisa diklik, pakai pseudo-element `::after` pada tautan itu. Jangan meletakkan tombol di dalam tautan, dan jangan membuat `<tr onClick>` tanpa tautan. | Aturan HTML: konten interaktif tidak boleh bersarang. | P |
| Aksi baris: satu `DropdownMenu` di kolom terakhir (`aria-label="Aksi untuk NAMA"`), di luar tautan. Bila aksinya hanya 1–2, boleh berupa tombol langsung. Pemicu ⋯ di header bernama "Lainnya", di baris "Aksi untuk ‹nama›" ([temuan UI #26](../plans/implementasi-workspace-dan-work.md#g5-k-perbaikan-konsistensi-ui)). Dalam satu menu, semua item berikon atau tidak satu pun ([temuan UI #21](../plans/implementasi-workspace-dan-work.md#g5-k-perbaikan-konsistensi-ui)). | [NN/g data tables](https://www.nngroup.com/articles/data-tables/) | V |
| Seleksi massal hanya bila ada aksi massal. Saat ini tidak ada; review diputuskan satu per satu. | NN/g data tables | V |
| Header sticky (`sticky top-0` di dalam kontainer scroll). Kolom pertama sticky bila tabel scroll horizontal (`stickyFirstColumn`). Area yang scroll horizontal bisa difokus (WCAG 2.1.1). `scroll-padding` agar fokus tidak tertutup (WCAG 2.4.11). | NN/g mobile tables, NN/g data tables | V |
| Angka rata kanan, Manrope `tabular-nums`. Teks rata kiri. Tanggal sesuai locale. | Lihat [Font dan angka](foundations.md#font-dan-angka). | P |
| Kolom dengan `width` tetap, sehingga baris yang datang tidak menggeser layout. | Lihat [Layout shift](foundations.md#layout-shift). | P |

`NAMA` adalah nama record di baris itu.

## Status tabel

- **Muat pertama**: baris skeleton setinggi baris asli, sebanyak ukuran halaman tetapi paling banyak
  10 (kartu paling banyak 5). Header tabel asli langsung tampil.
- **Ganti halaman, filter, atau sort**:
  - `placeholderData: keepPreviousData`;
  - saat `isPlaceholderData`, tabel diredupkan (`opacity-60`) dan diberi `aria-busy="true"`;
  - `isFetching` menyalakan indikator memuat;
  - tombol **Sebelumnya** dan **Berikutnya** nonaktif;
  - spinner kecil di area pagination bila lebih dari 300 ms.
- **Kosong**:
  - Belum ada data: sebut objeknya dan beri tombol aksi, mis. "Belum ada project" dan **Buat
    project**.
  - Tidak ada hasil untuk filter: "Tidak ada hasil untuk filter ini" dan tombol **Hapus filter**.
  - Jangan menampilkan keadaan kosong selama data masih dimuat.
  - Sumber: [NN/g empty states](https://www.nngroup.com/articles/empty-state-interface-design/) — V.
- **Error**: pesan di area tabel, tombol **Coba lagi**, dan `request_id`. Filter tetap
  dipertahankan.
- **Jumlah hasil** (bila ada `total`): `role="status"`, mis. "24 project".

## Ponsel: tabel menjadi kartu

- Kolom harus terbaca tanpa zoom. Tabel lebar boleh scroll horizontal asalkan ada petunjuk visual
  (kolom terpotong) dan kolom pertama dibekukan.
  [NN/g mobile tables](https://www.nngroup.com/articles/mobile-tables/) — V.
- Daftar yang tugasnya menemukan lalu membuka satu record menjadi kartu di bawah `md`
  (`renderCard`). Tabel di dalam kolom halaman detail berganti ke kartu saat kolomnya lebih sempit
  dari 48rem (`cardsBelow="container"`).
- Tabel yang tugasnya membandingkan angka (beban kerja, KPI per periode) memakai scroll horizontal
  dengan kolom pertama sticky, atau kartu yang hanya berisi kolom prioritas.

## Penerapan per layar

| Layar | Kolom desktop (urutan prioritas untuk ponsel) | Filter di URL | Ponsel |
|---|---|---|---|
| KPI saya | Tanpa `DataTable`: KPI dan objective, target, terakhir, isian, catatan dan bukti | `year` | Tetap tabel; di bawah `lg` target dan terakhir berada di kiri isian (lihat [KPI saya](screen-patterns.md#kpi-saya)) |
| Antrean review | Task (judul membuka Detail task), KPI atau Project, PIC utama, lama menunggu | `status` | Kartu: task, PIC utama, lama menunggu |
| Project | Nama (tautan), divisi, risiko, progres (bar dan jumlah selesai; kolom tidak ada saat filter status Selesai atau Dibatalkan), tanggal selesai, aksi | `division_id`, `risk`, `status`, `q` | Kartu: nama, risiko, progres, tanggal selesai |
| Objective (di divisi) | Satu tabel per misi, tanpa `DataTable`: objective (tautan) dengan panah untuk membuka KPI-nya sebagai baris, capaian, risiko, aksi | `year`, `mission`, `risk`, `view` | Tetap tabel; capaian dan risiko turun ke bawah nama |
| KPI (di objective dan divisi) | KPI, target, realisasi, capaian %, bobot %, penanggung jawab, sumber, risiko | `year`, `risk`, `view` | Kartu: nama, realisasi dan target, capaian, risiko. Bobot hanya di editor bobot. |
| User | Nama, email (`truncate`), role, divisi, status (terlihat bila bukan Aktif), aksi | `role`, `division_id`, `q` | Kartu: nama, role, divisi |
| Log audit | Waktu (absolut, sampai detik), aktor, aksi, entitas, request ID (monospace, tombol salin) | `entity_type`, `entity_id`, `actor_id`, `from`, `to` | Kartu. Detail sebelum dan sesudah di `Sheet` (desktop) atau route (ponsel). Rentang tanggal wajib dibatasi. |
| Kinerja | Divisi, nilai akhir, bar, capaian KPI, proyek, perlu perhatian | `year`, `division` | Kartu, nilai akhir tertinggi di atas |
