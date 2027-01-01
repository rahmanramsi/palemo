# Komponen field dan picker

Semua field tampil seragam dan tidak memakai picker bawaan browser. Aturan ini ditegakkan oleh
primitif di `src/components/ui`, komponen bersama di `src/shared/pickers` dan `src/shared/forms`, dan
penjaga ESLint.

Token yang dipakai (dari `src/styles/tokens.css` dan `src/styles/theme.css`):

- `--radius` (0.625rem) adalah dasar skala radius.
- `--radius-lg` = `var(--radius)` (kelas `rounded-lg`) untuk field dan tombol.
- `--radius-xl` = `--radius` × 1.4 (kelas `rounded-xl`) untuk kartu, panel, dialog, dan sheet.
- `--radius-sm` dan `--radius-md` hanya untuk bagian kecil di dalam komponen `src/components/ui`
  (item menu, chip).
- Border field `border-input`, fokus `ring`, invalid `destructive`.

## Semua field tampil seragam

- **Lakukan**: input, select, combobox, textarea, trigger date picker, dan tombol yang menempel di
  samping field memakai radius, tinggi, padding, border, ring fokus, tampilan error, dan tampilan
  nonaktif yang sama, diambil dari primitif di `src/components/ui`: `rounded-lg`, `border-input`,
  `focus-visible:ring-ring/50`, `aria-invalid:border-destructive`, `disabled` + `data-disabled`.
- **Jangan**: tinggi atau padding yang berbeda per form; warna border, fokus, atau error per field;
  tombol di samping field dengan radius atau tinggi lain.
- **Cek**: letakkan input, select, combobox, textarea, dan date picker dalam satu form. Tepi, tinggi,
  dan ring fokus (Tab) sejajar dan sama. Kirim form kosong: semua error tampil sama. Field nonaktif
  tampil sama. Di setiap layar yang punya field, ukur `getComputedStyle(el).borderRadius` dan
  tinggi semua jenis field dan tombol di sampingnya, juga radius kartu, panel, dan dialog. Nilai yang
  berbeda antarjenis field, antarlayar, atau antarkartu adalah temuan sedang. Pemeriksaan di satu
  form saja tidak cukup.
- **Sumber**: [shadcn theming](https://ui.shadcn.com/docs/theming),
  [shadcn Field (Base)](https://ui.shadcn.com/docs/components/base/field),
  [shadcn Input (Base)](https://ui.shadcn.com/docs/components/base/input).
- **Status**: Aturan proyek

## Tidak ada picker bawaan browser

- **Lakukan**: `Select` untuk sedikit pilihan tetap (status, prioritas, peran). `Combobox` untuk
  daftar panjang atau yang dicari (orang, divisi, project, objective). Tanggal memakai shadcn
  `Calendar` (react-day-picker) di dalam `Popover` di desktop dan di dalam `Drawer` (bottom sheet) di
  ponsel. Waktu, bulan, dan warna mengikuti pola yang sama.
- **Jangan**: `<select>` asli, `<input type="date|time|datetime-local|month|week|color">`, atau
  `<datalist>`.
- **Cek**: buka setiap field pilihan dan tanggal di Chrome, Safari, dan Firefox, desktop dan ponsel.
  Yang muncul adalah popup aplikasi, bukan picker OS atau browser.
- **Sumber**: [Base UI Select](https://base-ui.com/react/components/select),
  [MDN input type="month"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/month),
  [shadcn Drawer (Base)](https://ui.shadcn.com/docs/components/base/drawer).
- **Status**: Aturan proyek

## Satu skala radius dari tema

- **Lakukan**: ganti tampilan hanya lewat `--radius`. Field dan tombol `rounded-lg` (`--radius-lg`);
  kartu, panel, dialog, dan sheet `rounded-xl` (`--radius-xl`).
- **Jangan**: nilai arbitrer `rounded-[...]` di mana pun; kode di `features/` atau `shared/` yang
  menimpa `rounded-*` pada komponen field.
- **Cek**: `rg "rounded-\[" src` kosong; `rg "rounded-" src/features src/shared` tidak mengenai
  `Input`, `Textarea`, `SelectTrigger`, `ComboboxInput`, trigger tanggal, atau `Button` di samping
  field. Di layar, ubah `--radius` di DevTools: semua field, tombol, dan kartu ikut berubah.
- **Sumber**: [shadcn theming](https://ui.shadcn.com/docs/theming).
- **Status**: Aturan proyek

## Penjaga ESLint

- **Lakukan**: `eslint.config.js` menambah selector `no-restricted-syntax` (penjaga `fieldGuard`, di
  samping larangan `dangerouslySetInnerHTML`) yang berlaku di luar `src/components/ui` dan menolak:
  - JSX `<select>`;
  - `<input>` dengan `type` `date`, `time`, `datetime-local`, `month`, `week`, atau `color`;
  - `<datalist>`;
  - atribut `className` berisi `rounded-` pada komponen field (`Input`, `Textarea`,
    `SelectTrigger`, `ComboboxInput`, `ComboboxTrigger`, trigger tanggal).

  Pesan error menunjuk ke [Komponen field dan picker](#komponen-field-dan-picker).
- **Jangan**: menonaktifkan aturan dengan `eslint-disable` di `features/` atau `shared/`; menambah
  primitif field di luar `src/components/ui` untuk menghindari aturan.
- **Cek**: `bun run lint` lulus. Tambahkan sementara `<input type="date">` di sebuah fitur: lint
  gagal.
- **Status**: Aturan proyek

## Teks panjang memakai satu editor

- **Lakukan**: teks panjang tugas dan proyek yang ditampilkan berformat memakai `MarkdownEditor`
  (`src/shared/editor/markdown-editor.tsx`), varian `full` untuk deskripsi dan `compact` untuk komentar dan catatan
  review ([0085](../decisions/0085-satu-editor-teks.md)). Label, error, dan penghitungnya dipasang lewat `FormField`
  seperti field lain.
- **Lakukan**: nilai kosong dinilai dengan `isBlankMarkdown`, dan panjang dengan `markdownLength`. Editor tidak
  memotong teks, jadi form menahan pengiriman saat batas terlewati.
- **Lakukan**: editor dimuat lazy. Selama dimuat, kotak teks berukuran sama sudah bisa diketik.
  `preloadMarkdownEditor()` memuatnya lebih awal, mis. saat tombol pembuka form di-hover.
- **Jangan**: `Textarea` untuk teks yang ditampilkan berformat; editor kedua; `MarkdownEditor` untuk teks pendek seperti
  judul atau alasan satu baris.
- **Cek**: buka form dengan koneksi lambat dan langsung mengetik: tidak ada huruf yang hilang dan form tidak
  bergeser. Escape menutup menu `@` atau `/` dulu, baru dialognya. Di ponsel, teks 16 px dan layar tidak ter-zoom.
- **Status**: Aturan proyek

## Target sentuh di field dan popup

- **Lakukan**: trigger select, item combobox, sel hari kalender, tombol clear, dan tombol hapus chip
  ≥ 24×24 CSS px. Tinggi field sekitar 44 px di ponsel (`h-11`) dan `h-9` di desktop.
- **Jangan**: tombol ikon 20 px di baris rapat tanpa jarak.
- **Cek**: di 360 px, periksa ukuran setiap target di popup dan field dengan DevTools; tap sel
  kalender dan tombol hapus chip tanpa salah kena.
- **Sumber**: [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).
- **Status**: V

## Combobox mencari di server

- **Lakukan**: picker orang, divisi, dan project mencari di server (`filter={null}` +
  `filteredItems`), membatalkan request basi, memakai `limit`, dan mengambil tenant dari sesi di
  backend, bukan dari klien. Item terpilih tetap ada di `items`. Teks `Empty` dan `Status`
  diterjemahkan. Label opsi pendek; info sekunder (email) berupa teks muted.
- **Jangan**: memuat semua user tenant saat halaman dibuka; daftar orang panjang di `Select`;
  tombol, tautan, atau checkbox di dalam opsi.
- **Cek**: di tab Network, mengetik di picker orang memanggil endpoint dengan query dan `limit`, dan
  request lama dibatalkan. Tidak ada daftar penuh saat halaman dimuat. Ketik nama yang tidak ada:
  teks kosong yang diterjemahkan muncul.
- **Sumber**: [Base UI Combobox](https://base-ui.com/react/components/combobox),
  [APG listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/),
  [Base UI Select](https://base-ui.com/react/components/select).
- **Status**: V

## Field pilihan dan tanggal bisa diisi dengan keyboard

- **Lakukan**: pakai Combobox shadcn/Base UI apa adanya: fokus DOM tetap di input, Down atau
  Alt+Down membuka, Enter memilih, Escape menutup, Backspace menghapus chip (mode multiple).
  `Select`: typeahead, Home, End. Calendar: `autoFocus` saat dibuka, panah untuk hari dan minggu,
  PageUp/PageDown untuk bulan, Shift+PageUp/PageDown untuk tahun, Enter atau Space untuk memilih,
  dan footer sebagai live region yang mengumumkan tanggal terpilih.
- **Jangan**: popover, input, dan list buatan sendiri yang memindah fokus DOM ke list.
- **Cek**: isi setiap field pilihan dan tanggal hanya dengan keyboard; setelah ditutup, fokus kembali
  ke trigger.
- **Sumber**: [APG combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/),
  [DayPicker accessibility](https://daypicker.dev/guides/accessibility).
- **Status**: V

## Satu struktur field

- **Lakukan**: setiap kontrol berada di dalam `Field` dengan `FieldLabel`, `FieldDescription`
  opsional, dan `FieldError`. Invalid = `data-invalid` di `Field` + `aria-invalid` di kontrol.
  Nonaktif = `disabled` di kontrol + `data-disabled` di `Field`. Label hapus chip, `Empty`,
  `Status`, dan label kalender diterjemahkan.
- **Jangan**: kontrol tanpa nama aksesibel; placeholder sebagai label.
- **Cek**: pembaca layar (VoiceOver atau NVDA) membaca label dan error setiap field. Label chip dan
  kalender berbahasa sama dengan aplikasi di `en` dan `id`.
- **Sumber**: [Base UI Combobox](https://base-ui.com/react/components/combobox),
  [shadcn Select (Base)](https://ui.shadcn.com/docs/components/base/select),
  [shadcn Field (Base)](https://ui.shadcn.com/docs/components/base/field).
- **Status**: V

## Tanggal bisa diketik

- **Lakukan**: pakai satu `DateField` di `src/shared/pickers` (input, tombol kalender,
  Popover/Drawer, dan Calendar) di semua tempat. Input bisa diketik. Petunjuk format sesuai locale
  (`id`: DD/MM/YYYY; `en`: MM/DD/YYYY) terlihat dan dihubungkan lewat `aria-describedby`. Nilai
  di-parse saat blur. Kalender terbuka di tanggal yang diketik, atau hari ini. Tanggal terpilih ada
  di `aria-label` tombol kalender.
- **Jangan**: kalender sebagai satu-satunya cara mengisi tanggal; date picker yang berbeda per
  fitur; chrono-node.
- **Cek**: ketik tanggal lalu Tab: nilai tersimpan dan kalender membuka bulan itu. Ketik format
  salah: error tampil di bawah field. Pembaca layar membaca petunjuk format.
- **Sumber**: [APG date picker dialog example](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/),
  [shadcn Date Picker (Base)](https://ui.shadcn.com/docs/components/base/date-picker).
- **Status**: V

## Kalender mengikuti bahasa aplikasi

- **Lakukan**: Calendar menerima `locale` date-fns `id` atau `enUS` sesuai bahasa aplikasi, dan teks
  di input diformat dengan locale yang sama. Hanya dua locale itu yang diimpor.
- **Jangan**: kalender berbahasa Inggris di aplikasi berbahasa Indonesia; mengimpor semua locale.
- **Cek**: ganti bahasa di **Pengaturan saya**: nama bulan, nama hari, awal minggu, dan format input
  ikut berubah.
- **Sumber**: [DayPicker changing locale](https://daypicker.dev/localization/changing-locale).
- **Status**: V

## Tanggal memakai zona waktu organisasi

- **Lakukan**: Calendar menerima `timeZone` organisasi dari server (mis. `Asia/Jakarta`), bukan dari
  klien. Tanggal mulai dan tenggat dikirim dan diterima sebagai string `YYYY-MM-DD`. Timestamp
  berupa ISO UTC yang ditampilkan di zona organisasi. Konversi `TZDate` hanya di batas komponen.
- **Jangan**: `toISOString()` untuk nilai tanggal saja (hari bisa bergeser); zona browser untuk
  tanggal bisnis.
- **Cek**: set zona OS atau DevTools ke `America/Los_Angeles` dan `Pacific/Kiritimati`, pilih
  tanggal, simpan, lalu refresh. Tanggal yang tampil dan payload di Network sama dengan yang dipilih.
- **Sumber**: [DayPicker setting time zone](https://daypicker.dev/localization/setting-time-zone),
  [shadcn Calendar (Base)](https://ui.shadcn.com/docs/components/base/calendar).
- **Status**: S

## Bulan dan waktu tanpa input bawaan

- **Lakukan**: bulan (periode KPI) dipilih dengan `Select` atau Calendar
  `captionLayout="dropdown"` dan disimpan sebagai `YYYY-MM`. Waktu dipilih dengan `Combobox` slot
  waktu (mis. per 15 menit), disimpan sebagai `HH:mm`, lalu digabung dengan tanggal di zona
  organisasi di server.
- **Jangan**: `type=month` (Safari dan Firefox desktop menampilkan kotak teks); `type=time` bergaya
  Input; mem-parse teks waktu yang ditampilkan.
- **Cek**: pilih bulan dan waktu di Safari dan Firefox desktop: popup aplikasi sama dengan di
  Chrome, dan payload berupa `YYYY-MM` atau `HH:mm`.
- **Sumber**: [MDN input type="month"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/month),
  [MDN input type="time"](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/time).
- **Status**: V

## Warna dari palet swatch

- **Lakukan**: palet swatch sebagai radiogroup di Popover atau Drawer, swatch ≥ 24 px dengan nama
  aksesibel, dan input hex opsional. Hex divalidasi dan dinormalisasi di server.
- **Jangan**: `type=color`.
- **Cek**: pilih warna dengan keyboard dan sentuhan; pembaca layar membaca nama warna.
- **Sumber**: inferensi dari WCAG 2.5.8 dan APG listbox.
- **Status**: S

## Popover di desktop, drawer di ponsel

- **Lakukan**: Calendar, Combobox panjang, serta picker bulan dan warna tampil sebagai `Popover` di
  desktop dan `Drawer` Base UI di ponsel, lewat satu hook `useIsMobile`. `Drawer.Title` berisi label
  field. List atau grid yang digulir diberi `data-base-ui-swipe-ignore`. `Select` pendek tetap
  `Select` (dengan fallback sentuh Base UI). Popover modal merender tombol Close (boleh tersembunyi
  secara visual). Fokus saat dibuka dengan sentuhan dibiarkan default.
- **Jangan**: memasang Vaul; dua implementasi drawer; Calendar dalam popover kecil di 360 px.
- **Cek**: di 360 px, date picker dan picker orang terbuka sebagai bottom sheet berjudul label field;
  menggulir list tidak menutup sheet; keyboard virtual tidak muncul saat sheet dibuka. Di 1280 px,
  popover tampil di bawah trigger.
- **Sumber**: [Base UI Select](https://base-ui.com/react/components/select),
  [Base UI Popover](https://base-ui.com/react/components/popover),
  [shadcn Drawer (Base)](https://ui.shadcn.com/docs/components/base/drawer),
  [Base UI Drawer](https://base-ui.com/react/components/drawer).
- **Status**: V

## Penanda di pilihan

- **Lakukan**: beri penanda di depan pilihan yang punya identitas tetap:

| Pilihan | Penanda (`src/shared/display`) |
|---|---|
| Orang | `PersonInitials` |
| Divisi | `DivisionTile`, tiga huruf |
| Prioritas | `TaskPriorityIcon` |
| Status tugas | `TaskStatusIcon` ([Ikon status tugas](foundations.md#ikon-status-tugas)) |

- **Lakukan**: isi `mark` pada pilihan `SelectField`, `SelectControl`, dan `RemoteSelectControl`. Dalam satu kelompok,
  semua pilihan punya penanda atau tidak sama sekali.
- **Jangan**: penanda pada tahun, periode, tenggat, waktu tunda, dan pengaturan dokumen; ikon hiasan yang tidak
  membedakan pilihan.
- **Cek**: buka pemilih PIC, prioritas, dan status. Teks semua pilihan mulai di garis yang sama.
- **Status**: Aturan proyek

## Kalender dimuat lazy tanpa layout shift

- **Lakukan**: input dan trigger tanggal dimuat langsung. Isi popup Calendar dimuat lewat `lazy()` di
  tingkat atas modul, dengan `Suspense` yang fallback-nya skeleton seukuran kalender, Error Boundary
  untuk gagal muat, dan preload saat trigger di-hover atau mendapat fokus.
- **Jangan**: `lazy()` di dalam komponen; fallback spinner kecil yang membuat popup melompat ukuran.
- **Cek**: aktifkan "Layout Shift Regions" di DevTools, throttling Slow 4G, dan cache mati. Buka date
  picker pertama kali: tidak ada area biru dan popup tidak berubah ukuran. Di tab Network, chunk
  kalender dimuat saat hover atau buka, bukan saat halaman dimuat.
- **Sumber**: [React lazy](https://react.dev/reference/react/lazy).
- **Status**: S

## JavaScript awal tidak bertambah

- **Lakukan**: react-day-picker dan locale date-fns hanya ada di chunk kalender yang dimuat lazy.
  Catat ukuran chunk awal sebelum dan sesudah dengan satu build produksi setiap kali dependensi
  picker berubah.
- **Jangan**: mengimpor Calendar atau date-fns dari modul yang dimuat di awal; chrono-node.
- **Cek**: jalankan `bun run build` sebelum dan sesudah: chunk entry tidak bertambah. Catat ukuran
  chunk kalender di deskripsi perubahan.
- **Sumber**: [React lazy](https://react.dev/reference/react/lazy),
  [shadcn Date Picker (Base)](https://ui.shadcn.com/docs/components/base/date-picker).
- **Status**: S

## Satu konvensi wajib dan opsional

- **Lakukan**: field wajib memakai `FormField required` (atau `RequiredMark` di label field tunggal):
  `*` ditambah teks tersembunyi "required"/"wajib" untuk pembaca layar, dan atribut `required`.
  Form yang punya minimal satu field wajib memulai isinya dengan satu `RequiredNote` ("* Wajib").
  Pengecualian: form buat tugas, karena hanya judul yang harus diketik.
  Field opsional tidak diberi tanda apa pun. `RequiredMark` menggambar `*` sebagai `content` CSS
  dengan teks alternatif kosong (`content: '*' / ''`), sehingga pembaca layar hanya membacakan teks
  tersembunyi, bukan "bintang". Error field selalu tampil di bawah petunjuk
  (`FieldDescription`) lewat `FieldErrorMessage` (`src/shared/forms`), termasuk di field tunggal
  seperti pengaturan.
- **Jangan**: "(opsional)" atau "(optional)" di label; `RequiredNote` di form tanpa field wajib;
  error di atas petunjuk.
- **Cek**: buka setiap dialog dan form. Label tanpa "(opsional)". Form punya field wajib bila dan
  hanya bila "* Wajib" tampil di awalnya. Kirim form kosong: error tampil di bawah petunjuk.
- **Sumber**: [NN/g required fields](https://www.nngroup.com/articles/required-fields/).
- **Status**: Aturan proyek
