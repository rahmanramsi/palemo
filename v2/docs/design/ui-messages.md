# Pesan, tombol, dan status

Bagian ini melengkapi [Penulisan UI](ui-writing.md) untuk teks kosong, error, konfirmasi, toast,
tombol, menu, judul, serta progres, tenggat, dan risiko.

## Teks kosong, error, konfirmasi, dan toast

Pola umum: apa yang terjadi dan apa yang bisa dilakukan, paling banyak satu kalimat pendek dan satu
aksi. Kapan memakai konfirmasi atau Urungkan diatur di
[Konfirmasi dan urungkan](interaction-and-motion.md#konfirmasi-dan-urungkan); waktu tampil error diatur di
[Validasi](forms.md#validasi).

### Keadaan kosong berisi judul, satu kalimat, dan satu aksi

- **Lakukan**: `No tasks yet · Create task` / `Belum ada task · Buat task`.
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
  Try again` / `Task tidak bisa dimuat · Coba lagi`. Judul kegagalan adalah satu string terjemahan
  utuh, bukan disusun dari caption.
- **Jangan**: `There was a problem` / `Ada masalah`; penyebab karangan seperti `Server is busy` /
  `Server sedang sibuk`; kontrol yang dinonaktifkan diam-diam.
- **Cek**: blokir request di DevTools. Area yang gagal menampilkan pesan dan **Coba lagi**, dan
  kontrol lain tidak mati tanpa keterangan.
- **Sumber**: Primer empty states, Primer degraded experiences,
  [Atlassian error messages](https://atlassian.design/foundations/content/designing-messages/error-messages).
- **Status**: V

### Pesan sukses hemat

- **Lakukan**: toast berisi satu fakta, ditambah **Urungkan** bila aksinya bisa dibalik: `Checklist
  item deleted · Undo` / `Item checklist dihapus · Urungkan`. Lewati pesan bila hasilnya sudah terlihat (inline
  edit yang langsung menampilkan nilai baru, atau redirect ke objek baru).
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

- **Lakukan**: `Add checklist item` / `Tambah item checklist`; `Audit log` / `Log audit`.
- **Jangan**: `Add Checklist Item` / `Tambah Item Checklist`.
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
  - Tombol muat lagi dan tombol buka-tutup menyebut objeknya (`Load more tasks` / `Muat task
    lainnya`, `Show full text` / `Tampilkan teks lengkap`, `Hide full text` / `Sembunyikan teks lengkap`), bukan `Load more` atau `Show less`.
- **Sumber**: [GOV.UK button](https://design-system.service.gov.uk/components/button/),
  [Primer saving](https://primer.style/product/ui-patterns/saving/).
- **Status**: V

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

- **Lakukan**: `Go to My work` / `Buka Pekerjaan saya`.
- **Jangan**: `Click here` / `Klik di sini`; `More` / `Selengkapnya` tanpa objek.
- **Cek**: baca setiap tautan tanpa konteks di sekitarnya; tujuannya tetap jelas.
- **Sumber**: Apple HIG writing,
  [Primer content](https://primer.style/product/getting-started/foundations/content/).
- **Status**: V

## Progres, tenggat, dan risiko

### Progres dan risiko adalah dua elemen terpisah

- **Lakukan**: progres berupa angka dengan satuan dan target (`3 of 8 KPIs` / `3 dari 8 KPI`,
  `62%`). Risiko berupa badge kata tetap dengan ikon di sebelahnya.
- **Jangan**: `62% (at risk)` / `62% (berisiko)` sebagai satu teks; bar progres merah sebagai
  satu-satunya tanda risiko.
- **Cek**: di kartu objective dan project, progres dan risiko bisa dibaca terpisah, dan risiko tetap
  terbaca dalam mode grayscale.
- **Sumber**: [Asana progress and status](https://help.asana.com/s/article/progress-status-and-connecting-work-to-goals?language=en_US),
  Linear updates, [Atlassian lozenge](https://atlassian.design/components/lozenge/usage).
- **Status**: V

### Set kata risiko kecil dan tetap

- **Lakukan**: hanya `On track` / `Sesuai rencana`, `At risk` / `Berisiko`, dan `Late` / `Terlambat`,
  selalu berupa kata, warna, dan ikon: centang untuk sesuai rencana, segitiga peringatan untuk
  berisiko, jam untuk terlambat, dan garis datar untuk belum terukur (`risk-counts.tsx` di
  `src/features/dashboard`). Keadaan tanpa data memakai label netral abu-abu `Not measured
  yet` / `Belum terukur`.
- **Jangan**: label baru per layar (`Critical` / `Kritis`, `Warning` / `Waspada`); warna tanpa kata.
- **Cek**: kumpulkan semua label risiko di dashboard, divisi, objective, dan project; hanya set yang
  sama yang dipakai.
- **Sumber**: Linear updates, Asana progress and status,
  [Atlassian goal status](https://support.atlassian.com/platform-experiences/docs/use-goal-status-to-track-objectives-and-key-results/),
  [15Five objectives status report](https://success.15five.com/hc/en-us/articles/360037230592-Objectives-dashboard-reports).
- **Status**: V

### Cara hitung risiko dan tenggat ada di bantuan

- **Lakukan**: ambang, pita nilai, dan jendela waktu (mis. "segera jatuh tempo" = N hari) ditulis di
  popover **?** atau halaman bantuan (lihat
  [Aturan sistem di tooltip, popover, atau halaman bantuan](ui-writing.md#aturan-sistem-di-tooltip-popover-atau-halaman-bantuan)),
  dengan angka yang sama dengan yang dipakai API.
- **Jangan**: aturan hitung sebagai kalimat permanen di kartu atau dashboard.
- **Cek**: setiap badge risiko dan chip tenggat punya jalan ke aturannya, dan tidak ada paragraf
  aturan di layar.
- **Sumber**: Atlassian goal status, Atlassian Focus insights, Linear updates.
- **Status**: V

### State tanggal dipisah dari status risiko

- **Lakukan**: `Overdue by 3 days` / `Terlambat 3 hari` dan `No update` / `Belum diperbarui` sebagai
  chip tanggal tersendiri, dengan jendela tetap yang didokumentasikan.
- **Jangan**: menggabungkan state tanggal ke status risiko tanpa aturan yang diumumkan.
- **Cek**: filter tanggal dan filter risiko adalah kontrol terpisah; chip tanggal tidak memakai warna
  badge risiko.
- **Sumber**: Linear updates,
  [15Five navigate the objectives tab](https://success.15five.com/hc/en-us/articles/360032868252-Navigate-the-Objectives-tab),
  Atlassian Focus insights.
- **Status**: V

Enum risiko API (`on_track`, `at_risk`, `late`) memasukkan "terlambat" ke status risiko, dan nilainya
dihitung sistem, bukan dipilih user. Selama enum itu dipakai, aturan hitungnya wajib
tersedia di bantuan, dan kata `Terlambat` dipakai untuk dua konsep: tenggat task dan risiko.

### Pengingat berisi jumlah dan satu aksi

- **Lakukan**: `3 objectives need an update · Update` / `3 objective perlu diperbarui · Perbarui`,
  hanya untuk yang belum diperbarui.
- **Jangan**: kalimat ajakan panjang; pengingat ke orang yang sudah memperbarui.
- **Cek**: kartu atau notifikasi pengingat berisi angka dan satu tombol.
- **Sumber**: [Lattice notifications for goals](https://help.lattice.com/hc/en-us/articles/1500001419661-A-List-of-Notifications-for-Goals),
  Asana progress and status.
- **Status**: V
