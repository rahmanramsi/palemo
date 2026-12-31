# Pesan, tombol, dan status

Bagian ini melengkapi [Penulisan UI](ui-writing.md) untuk teks kosong, error, konfirmasi, toast,
tombol, menu, judul, serta progres, tenggat, dan tanda Terlambat.

## Teks kosong, error, konfirmasi, dan toast

Pola umum: sebutkan keadaannya, paling banyak satu kalimat pendek dan satu aksi
([Sebutkan keadaannya](#sebutkan-keadaannya)). Kapan memakai konfirmasi atau Urungkan diatur di
[Konfirmasi dan urungkan](interaction-and-motion.md#konfirmasi-dan-urungkan); waktu tampil error diatur di
[Validasi](forms.md#validasi).

### Sebutkan keadaannya

Keputusan: [0074](../decisions/0074-komentar-terpisah-dan-teks-ringkas.md).

- **Lakukan**: fakta, lalu aksi singkat setelah titik tengah bila ada. Paling banyak satu kalimat.
- **Jangan**: "dulu", akhiran "-nya", "sebentar lagi", atau penjelasan cara kerja sistem.

| Jangan | Lakukan |
|---|---|
| Hapus KPI-nya dulu. | Masih ada 3 KPI |
| Timer sudah berjalan. Hentikan dulu sebelum memulai yang lain. | Timer lain masih berjalan |
| Permintaan tidak bisa dibaca. Muat ulang halaman lalu coba lagi. | Terjadi kesalahan · Muat ulang |
| Bobot yang tersisa dibagi rata. Tindakan ini tidak bisa diurungkan. | Bobot dibagi rata ke KPI lain. Tidak bisa diurungkan. |

- **Angka** hanya bila halaman mengetahui jumlah sebenarnya. Tanpa angka: `Masih ada tugas`.
- **Akibat permanen** tetap disebut: `Tidak bisa diurungkan`.
- **Aksi** seperti **Muat ulang** hanya disebut bila bisa dilakukan di tempat pesan itu tampil.
  Toast (`showErrorToast`) dan `FormErrorAlert` menampilkan **Muat ulang** sebagai tombol, bukan teks.
- **Cek**: `apps/web/tests/audit-labels.test.ts` menolak "dulu", "berkas", dan "task" di katalog `id`.
- **Status**: Aturan proyek

### Keadaan kosong berisi judul, satu kalimat, dan satu aksi

- **Lakukan**: `No tasks yet · Create task` / `Belum ada tugas · Buat tugas`.
- **Jangan**: beberapa paragraf; tiga tombol; keadaan kosong yang hanya berkata `Nothing here` /
  `Tidak ada apa-apa` tanpa jalan keluar.
- **Cek**: setiap daftar kosong (data dev atau filter tanpa hasil) menampilkan judul, paling banyak
  satu kalimat, dan satu aksi 1–2 kata (atau **Hapus filter** untuk filter tanpa hasil).
- **Sumber**: [Atlassian empty state](https://atlassian.design/foundations/content/designing-messages/empty-state),
  [Primer empty states](https://primer.style/product/ui-patterns/empty-states/). Sumber membolehkan
  1–2 kalimat; Palemo membatasi satu kalimat.
- **Status**: V

### Error field menyebut cara memperbaikinya

- **Lakukan**: `Enter a target between 1 and 100` / `Masukkan target antara 1 dan 100`. Error tampil
  di dekat field.
- **Jangan**: `Invalid input` / `Input tidak valid`; `This field is required` / `Field ini wajib`;
  error validasi di dialog terpisah.
- **Cek**: kirim form kosong dan form dengan nilai di luar batas. Setiap error menyebut perbaikannya
  dan tampil di bawah field.
- **Sumber**: GOV.UK error message, Apple HIG writing,
  [Microsoft dialogs](https://learn.microsoft.com/en-us/windows/apps/design/controls/dialogs-and-flyouts/dialogs).
- **Status**: V

### Kegagalan disebut spesifik, penyebab tidak dikarang

- **Lakukan**: konten yang gagal dimuat diganti pesan spesifik dan aksi: `Tasks couldn’t be loaded ·
  Try again` / `Tugas tidak bisa dimuat · Coba lagi`. Judul kegagalan adalah satu string terjemahan
  utuh, bukan disusun dari caption.
- **Jangan**: `There was a problem` / `Ada masalah`; penyebab karangan seperti `Server is busy` /
  `Server sedang sibuk`; kontrol yang dinonaktifkan diam-diam.
- **Cek**: blokir request di DevTools. Area yang gagal menampilkan pesan dan **Coba lagi**, dan
  kontrol lain tidak mati tanpa keterangan.
- **Sumber**: Primer empty states, Primer degraded experiences,
  [Atlassian error messages](https://atlassian.design/foundations/content/designing-messages/error-messages).
- **Status**: V

### Pesan sukses hemat

- **Lakukan**: toast berisi satu fakta, ditambah **Urungkan** bila aksinya bisa dibalik: `Unlinked
  ‹name› · Undo` / `Tautan ‹name› dilepas · Urungkan`. Lewati pesan bila hasilnya sudah terlihat, mis.
  inline edit yang langsung menampilkan nilai baru. Membuat task atau objective tidak memindahkan
  halaman; toast-nya punya satu aksi untuk membukanya (`Open task` / `Buka tugas`).
- **Jangan**: `Success! Your task was deleted successfully.` / `Berhasil! Task Anda sudah berhasil
  dihapus.`; toast setelah perubahan yang sudah terlihat di layar.
- **Cek**: lakukan setiap aksi simpan dan hapus. Toast hanya muncul bila hasilnya tidak terlihat, dan
  isinya satu fakta dan paling banyak satu aksi.
- **Sumber**: [Primer notification messaging](https://primer.style/product/ui-patterns/notification-messaging/),
  Atlassian success messages. Atlassian memakai toast, sedangkan Primer memakai pesan inline;
  Palemo memakai toast.
- **Status**: V

### Konfirmasi destruktif menyebut aksi dan objek

- **Lakukan**: judul `Delete objective “Q3”?` / `Hapus objective “Q3”?`. Isi satu kalimat tentang
  akibatnya dan apakah bisa dipulihkan. Tombol `Delete objective` / `Hapus objective` dan `Cancel` /
  `Batal`.
- **Jangan**: `Are you sure?` / `Apakah Anda yakin?`; tombol `Yes` / `No` / `Ya` / `Tidak`; nada
  menakutkan (`WARNING: This is dangerous!` / `PERINGATAN: Ini berbahaya!`); lebih dari dua aksi.
- **Cek**: buka setiap `AlertDialog`; judul, isi, dan dua tombol sesuai pola.
- **Sumber**: [M3 dialogs](https://m3.material.io/components/dialogs/guidelines), Microsoft dialogs,
  M3 UX writing.
- **Status**: V

## Tombol, menu, dan judul

### Sentence case

- **Lakukan**: `Add sub-task` / `Tambah sub-tugas`; `Audit log` / `Log audit`.
- **Jangan**: `Add Sub-Task` / `Tambah Sub-Tugas`.
- **Cek**: judul, heading, label, item menu, navigasi, dan tombol.
- **Sumber**: M3 UX writing.
- **Status**: V

### Tombol berisi kata kerja dan objek

- **Lakukan**: `Save actual` / `Simpan realisasi`; `Submit for review` / `Ajukan review`; `Create
  project` / `Buat project`.
- **Jangan**: `OK`, `Submit`, `Go` / `OK`, `Kirim`, `Lanjut` sebagai tombol utama yang tidak menyebut
  objeknya.
- **Cek**: baca label setiap tombol utama; label menjelaskan apa yang terjadi saat dipilih.
- **Elipsis**:
  - Label aksi (tombol, item menu, menu baris, header) tidak memakai `…`, termasuk yang membuka
    dialog atau konfirmasi.
  - Label yang sama dipakai di header dan menu (`Edit objective` / `Ubah objective`, bukan `Edit
    objective…`).
  - `…` hanya untuk status proses (`Saving…` / `Menyimpan…`) dan teks yang dipotong.
  - Tombol muat lagi dan tombol buka-tutup menyebut objeknya (`Load more tasks` / `Muat tugas
    lainnya`, `Show full text` / `Tampilkan teks lengkap`, `Hide full text` / `Sembunyikan teks lengkap`), bukan `Show less`. `Load more` / `Muat
    lainnya` hanya di panel yang berisi satu daftar, mis. lonceng.
- **Sumber**: [GOV.UK button](https://design-system.service.gov.uk/components/button/),
  [Primer saving](https://primer.style/product/ui-patterns/saving/).
- **Status**: V

### Label menu

- **Lakukan**: tulis item sebagai kata kerja dan objek, 2 sampai 4 kata: `Edit objective` / `Ubah
  objective`, `Export Excel` / `Ekspor Excel`. Sebut cakupannya bila dua aksi bisa tertukar: `Archive
  project` / `Arsipkan proyek` di menu proyek, bukan `Archive` / `Arsipkan`.
- **Urutan**: aksi yang sering dipakai di atas, lalu kelompok lain. Arsipkan dan hapus paling bawah,
  setelah pemisah.
- **Jangan**: kata benda saja (`Export` tanpa objek, `Vision` / `Visi`); kalimat; hapus di antara aksi lain.
- **Cek**: buka setiap menu ⋯. Setiap item menjawab "apa yang dilakukan" dan "terhadap apa", tanpa
  melihat halaman di belakangnya.
- **Status**: Aturan proyek

### Satu tombol utama per tampilan

- **Lakukan**: satu tombol primary per tampilan. Varian destructive hanya untuk hapus atau tolak
  yang tidak bisa dibalik.
- **Jangan**: dua tombol primary berdampingan; tombol merah untuk `Cancel` / `Batal`.
- **Cek**: hitung tombol primary dan destructive di setiap layar dan dialog.
- **Sumber**: GOV.UK button.
- **Status**: V

### Kata kerja netral terhadap cara input

- **Lakukan**: `Select a reviewer` / `Pilih reviewer`; `Enter a target` / `Masukkan target`.
- **Jangan**: `Click a reviewer` / `Klik reviewer`; `Tap here` / `Ketuk di sini`.
- **Cek**: cari "click", "tap", "klik", dan "ketuk" di teks layar.
- **Sumber**: [Microsoft describing interactions with UI](https://learn.microsoft.com/en-us/style-guide/procedures-instructions/describing-interactions-with-ui).
- **Status**: V

### Tautan menyebut tujuannya

- **Lakukan**: `Go to Tasks` / `Buka Tugas`.
- **Jangan**: `Click here` / `Klik di sini`; `More` / `Selengkapnya` tanpa objek.
- **Cek**: baca setiap tautan tanpa konteks di sekitarnya; tujuannya tetap jelas.
- **Sumber**: Apple HIG writing,
  [Primer content](https://primer.style/product/getting-started/foundations/content/).
- **Status**: V

## Progres, tenggat, dan tanda Terlambat

### Progres dan Terlambat adalah dua elemen terpisah

- **Lakukan**: progres berupa angka dengan satuan dan target (`3 of 8 KPIs` / `3 dari 8 KPI`,
  `62%`). **Terlambat** berupa badge dengan ikon di samping nama.
- **Jangan**: `62% (late)` / `62% (terlambat)` sebagai satu teks; bar progres merah sebagai
  satu-satunya tanda terlambat.
- **Cek**: di kartu objective dan project, progres dan Terlambat bisa dibaca terpisah, dan Terlambat tetap
  terbaca dalam mode grayscale.
- **Sumber**: [Asana progress and status](https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals?language=en_US),
  Linear updates, [Atlassian lozenge](https://atlassian.design/components/lozenge/usage).
- **Status**: V

### Hanya tanda Terlambat

- **Lakukan**: KPI, objective, dan proyek yang terlambat memakai `Late` / `Terlambat` di samping nama, berupa
  kata, warna, dan ikon jam (`LateBadge` di `src/shared/display/status-badge.tsx`). Yang tidak terlambat tidak
  memakai tanda. Capaian yang belum terukur tampil sebagai "–"
  ([0071](../decisions/0071-tanpa-tanda-berisiko.md)).
- **Jangan**: kata untuk keadaan baik (`On track` / `Sesuai rencana`); kolom `Risk` / `Risiko`; label baru per
  layar (`Critical` / `Kritis`, `Warning` / `Waspada`); warna tanpa kata.
- **Cek**: di dashboard, divisi, objective, dan project, satu-satunya tanda adalah **Terlambat**.
- **Status**: Aturan proyek

### Cara hitung Terlambat dan tenggat ada di bantuan

- **Lakukan**: ambang, pita nilai, dan jendela waktu (mis. "segera jatuh tempo" = N hari) ditulis di
  popover **?** atau halaman bantuan (lihat
  [Aturan sistem di tooltip, popover, atau halaman bantuan](ui-writing.md#aturan-sistem-di-tooltip-popover-atau-halaman-bantuan)),
  dengan angka yang sama dengan yang dipakai API.
- **Jangan**: aturan hitung sebagai kalimat permanen di kartu atau dashboard.
- **Cek**: setiap layar dengan badge Terlambat atau chip tenggat punya jalan ke aturannya, dan tidak ada paragraf
  aturan di layar.
- **Sumber**: Atlassian goal status, Atlassian Focus insights, Linear updates.
- **Status**: V

### Tenggat tugas dipisah dari tanda Terlambat

- **Lakukan**: `Overdue by 3 days` / `Terlambat 3 hari` dan `No update` / `Belum diperbarui` sebagai
  chip tanggal tersendiri, dengan jendela tetap yang didokumentasikan.
- **Jangan**: menggabungkan state tanggal ke tanda Terlambat tanpa aturan yang diumumkan.
- **Cek**: filter tanggal dan filter Terlambat adalah kontrol terpisah; chip tanggal tidak memakai warna
  badge Terlambat.
- **Sumber**: Linear updates,
  [15Five navigate the objectives tab](https://success.15five.com/hc/en-us/articles/360032868252-Navigate-the-Objectives-tab),
  Atlassian Focus insights.
- **Status**: V

API menghitung nilai `late` (`risk` dan `risk_status`); web hanya menampilkan nilai itu. Kata `Terlambat` dipakai
untuk dua konsep: tenggat tugas, dan KPI, objective, atau proyek yang lewat akhir tanpa selesai. Aturannya ada di
bantuan.

### Pengingat berisi jumlah dan satu aksi

- **Lakukan**: `3 objectives need an update · Update` / `3 objective perlu diperbarui · Perbarui`,
  hanya untuk yang belum diperbarui.
- **Jangan**: kalimat ajakan panjang; pengingat ke orang yang sudah memperbarui.
- **Cek**: kartu atau notifikasi pengingat berisi angka dan satu tombol.
- **Sumber**: [Lattice notifications for goals](https://help.lattice.com/hc/en-us/articles/1500001419661-A-List-of-Notifications-for-Goals),
  Asana progress and status.
- **Status**: V
