# Form dan field

Bagian ini menetapkan isi form, tempat form, validasi, penanganan error API, model simpan, dan
komponen field.

## Isi form

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Label terlihat di atas field. Placeholder tidak menggantikan label, dan teksnya juga wajib 4.5:1 (WCAG 1.4.3). | shadcn `Field` + `FieldLabel`. Petunjuk dan aturan format memakai `FieldDescription` di bawah kontrol, lalu error, untuk semua jenis field (teks, pilihan, tanggal, orang). Dengan satu posisi ini, kontrol dalam satu baris tetap sejajar dan petunjuk format tanggal menempel pada field-nya. | [NN/g placeholders](https://www.nngroup.com/articles/form-design-placeholders/), [NN/g web forms](https://www.nngroup.com/articles/web-form-design/) | V |
| Satu kolom. Pengecualian: field pendek yang saling terkait (tanggal mulai dan selesai), dan [form buat tugas](screen-patterns.md#form-buat-tugas). | Semua form. | NN/g web forms | V |
| Tandai field wajib. | Lihat [Satu konvensi wajib dan opsional](fields-and-pickers.md#satu-konvensi-wajib-dan-opsional). | [NN/g required fields](https://www.nngroup.com/articles/required-fields/) | V |
| Jelaskan aturan format sejak awal. | Batas panjang teks mengikuti [Hapus teks yang tidak dibutuhkan](ui-writing.md#hapus-teks-yang-tidak-dibutuhkan). | NN/g web forms | V |
| Jangan memakai tombol Reset atau Clear. Batal tampil lebih lemah dari tombol kirim: variant `outline` di semua dialog. | — | idem | V |
| `autocomplete`, `inputmode`, dan `enterkeyhint` sesuai data. | Login: `autocomplete="username"` dan `current-password`. User baru: `name`, `email`. Angka: `inputmode="decimal"` atau `numeric`. Field terakhir: `enterkeyhint="done"`; catatan review: `enterkeyhint="send"`. | — | B (dukungan browser `enterkeyhint` belum dicek) |
| Satu tombol primary per form. | — | — | P |

## Penempatan form

Dasar pemilihan tempat form:

- Modal cocok untuk input singkat yang dibutuhkan agar proses bisa lanjut, dan buruk untuk
  keputusan yang membutuhkan informasi di belakang modal atau untuk alur yang kompleks.
- Bottom sheet dipakai untuk interaksi singkat, tidak bertumpuk, punya tombol tutup, dan tertutup
  oleh tombol Back.
- Dialog mengunci fokus, Esc menutupnya, dan fokus kembali ke pemicu.
- shadcn `Drawer` memakai Base UI (bukan Vaul, yang tidak lagi dipelihara). Pola responsive dialog
  dari shadcn memakai `Dialog` di desktop dan `Drawer` di ponsel. Di Palemo, `useIsMobile`
  (`src/shared/overlays/use-media-query.ts`) memakai breakpoint `md`.

Sumber: [NN/g modal and nonmodal dialogs](https://www.nngroup.com/articles/modal-nonmodal-dialog/),
[NN/g bottom sheets](https://www.nngroup.com/articles/bottom-sheet/),
[APG dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/),
[shadcn Drawer](https://ui.shadcn.com/docs/components/drawer),
[Vaul README](https://github.com/emilkowalski/vaul) — V.

Pilih tempat form dengan tabel berikut. Batas jumlah field adalah heuristik tim (P), bukan angka
dari sumber.

| Tempat | Dipakai bila |
|---|---|
| Inline edit | Satu field, risiko rendah, sering dipakai, disimpan dengan Enter atau **Simpan** tanpa membuka form. Hanya di halaman detail. |
| Responsive dialog (`Dialog` di desktop, `Drawer` di ponsel) | Paling banyak 4 field sederhana, selesai dalam kurang dari 1 menit, tidak perlu melihat konten di belakangnya, dan kehilangan isinya tidak masalah. |
| `Sheet` samping (desktop) atau route (ponsel) | Mengedit satu record sambil tetap melihat daftar, atau memilih orang dari daftar panjang. |
| Route sendiri | Lebih dari 4–6 field, beberapa bagian, rich text, perlu link langsung atau aman saat refresh, atau risiko kehilangan perubahan tinggi. |

### Setiap form tercatat di tabel penempatan

- **Lakukan**: pilih tempat form dengan tabel keputusan di atas. Form baru yang belum tercantum
  ditambahkan ke tabel penempatan form Palemo sebelum dibangun.
- **Jangan**: menentukan tempat form per layar tanpa mencatatnya.
- **Cek**: setiap form yang terlihat di layar tercantum di tabel dengan tempat yang sama.
- **Sumber**: [NN/g modal and nonmodal dialogs](https://www.nngroup.com/articles/modal-nonmodal-dialog/),
  [GOV.UK question pages](https://design-system.service.gov.uk/patterns/question-pages/),
  [M3 dialogs](https://m3.material.io/components/dialogs/guidelines).
- **Status**: V

### Form tidak tertanam di halaman daftar

- **Lakukan**: form create dibuka dari aksi utama daftar (dialog atau route sesuai tabel). Inline
  edit hanya untuk satu field di halaman detail.
- **Jangan**: form create yang selalu terbuka di atas atau di bawah tabel; inline edit di dalam
  form.
- **Cek**: halaman daftar tanpa interaksi tidak menampilkan field form selain filter.
- **Sumber**: [Atlassian inline edit](https://atlassian.design/components/inline-edit/usage).
- **Status**: V

Penempatan form Palemo:

| Form | Tempat | Catatan |
|---|---|---|
| Buat atau ubah objective (misi, nama, deskripsi, tahun) | Responsive dialog (`?new=objective`, `?edit=objective`) | Misi dipilih dengan `Combobox` dan wajib. Dari **Tambah objective** di sebuah misi, misi dan tahun sudah terisi. Setelah dibuat, halaman tetap dan toast menawarkan membukanya. |
| Buat atau ubah KPI | Route `/objectives/$objectiveId/kpis/new` dan `/objectives/$objectiveId/kpis/$kpiId/edit` | Berisi definisi, nilai awal dan target opsional, opsi **hanya dipantau**, frekuensi dan agregasi, serta bobot. Pilihan 2–3 opsi memakai `RadioGroup`; PIC memakai `Combobox`. Dibuka dari Tujuan divisi, Peta, atau halaman objective: setelah dibuat, kembali ke sana. |
| Editor bobot KPI | Di tempat, di halaman objective | Lihat [Tujuan, objective, KPI, dan editor bobot](screen-patterns.md#tujuan-objective-kpi-dan-editor-bobot). |
| Isi realisasi KPI milik sendiri | Di tempat, di [KPI saya](screen-patterns.md#kpi-saya) | Pengecualian aturan form di halaman daftar: halaman ini adalah lembar isian ([0066](../decisions/0066-kpi-saya-sebagai-lembar-isian.md)). |
| Isi atau ubah realisasi satu KPI | Responsive dialog (`?kpi=ID&checkin=new`) di panel dan halaman objective dan KPI | Angka, catatan, dan bukti. Periode kosong dikirim dengan `create_only`; periode terisi dengan `If-Match` versi yang dilihat, jadi angka orang lain yang lebih baru tampil sebagai konflik. |
| Impor objective dari Excel | Route `/division/import` | Proses dengan beberapa langkah dan pratinjau. |
| Buat project | Route `/projects/new` | Divisi, nama, deskripsi ([editor teks](fields-and-pickers.md#teks-panjang-memakai-satu-editor)), tanggal mulai dan selesai. |
| Buat task lepas | Responsive dialog (`?new=task`), atau di tempat lewat **+** di kolom papan dan hari kalender, atau klik tempat kosong di Timeline | Pengecualian batas 4 field: hanya judul yang harus diketik ([Form buat tugas](screen-patterns.md#form-buat-tugas)). Divisi bawaan dari `/me`. Setelah simpan, toast berisi tautan **Buka task**. |
| Ubah task | Di tempat, di Detail task dan panel task | Pilihan dan tanggal tersimpan saat dipilih; judul dengan Enter; deskripsi tersimpan otomatis. Tidak ada dialog edit ([Detail task](screen-patterns.md#detail-task)). |
| Sub-tugas | Di tempat, di bagian **Sub-tugas** Detail task induk: tombol **Tambah sub-tugas** membuka isian judul; Enter menyimpan dan mengosongkan isian, Esc menutup. | PIC terisi dari PIC induk ([0055](../decisions/0055-sub-task-menggantikan-checklist.md)). |
| Keputusan review | Di bagian **Keputusan** Detail task, dengan bar keputusan sticky di bawah | Lihat [Antrean review dan keputusan](screen-patterns.md#antrean-review-dan-keputusan). Bukan modal, karena reviewer perlu melihat hasil kerja. |
| Anggota dan reviewer objective atau project | `Sheet` samping (`?people=edit`), lebar penuh di ponsel | `Combobox` multi-pilih dengan pencarian (debounce 300 ms). |
| Buat user (nama, email, role, divisi) | Responsive dialog | 4 field. |
| Ubah role user | `Select` + `AlertDialog` konfirmasi | Role memengaruhi akses. |
| Nama divisi dan awalan nomor tugas | Responsive dialog di konsol admin › **Divisi** | Satu field. |
| Visi dan semua misi divisi | Satu responsive dialog **Ubah visi dan misi**: `?about=vision`, `?about=mission` (dengan baris misi baru), atau `?editMission=ID` (kursor di misi itu) | Pengecualian batas 4 field, karena semua isiannya sejenis ([0065](../decisions/0065-halaman-divisi-berpusat-pada-misi.md)). Disimpan sekali lewat `PATCH /divisions/{id}` dengan `If-Match` (412 tampil sebagai konflik). `missions` berisi seluruh daftar: urutannya menjadi urutan misi, dan misi tersimpan yang tidak dikirim diarsipkan. Misi lama yang dikosongkan adalah error di barisnya; paling banyak 20 misi. |
| Tambah anggota divisi | Responsive dialog dari **Tambah anggota** di halaman **Anggota**; role anggota yang sudah ada diubah lewat menu barisnya | User dan role. Role Supervisor hanya ada bila `can_manage_supervisors`. |
| Tim dan anggota tim | Dialog `?new=team` dan `Sheet` `?team=ID` di halaman divisi konsol admin | — |
| Arsipkan divisi | `AlertDialog`, lalu toast **Urungkan** | — |
| Editor knowledge | Route, editor dimuat secara lazy | Penjaga perubahan belum tersimpan berlaku (lihat [Perubahan belum tersimpan](#perubahan-belum-tersimpan)). |
| Profil, bahasa, tema | Route `/settings` | Bahasa dan tema langsung berlaku tanpa Simpan. Bahasa dikirim lewat `PATCH /me`. |

## Modal dan drawer

- **Tidak ada modal bertumpuk.** Satu-satunya pengecualian adalah `AlertDialog` **Buang
  perubahan?** di atas form.
- **Drawer ponsel**:
  - tinggi mengikuti isi, paling tinggi ±90 `dvh`;
  - isi di-scroll di dalam drawer (`overscroll-behavior: contain`);
  - tombol aksi di footer sticky dengan `env(safe-area-inset-bottom)`;
  - selalu ada tombol tutup (X), karena handle geser mudah terlewat.
- **Keyboard virtual**:
  - Base UI Drawer punya `Drawer.VirtualKeyboardProvider`, yang menggulir field fokus agar terlihat
    dan menyediakan `--drawer-keyboard-inset` (beri fallback `0px`).
  - Meta viewport `interactive-widget=resizes-content` (sudah dipasang di `index.html`) didukung
    Chrome Android 108, Firefox Android 133, dan Safari 27.3.
  - API `VirtualKeyboard` hanya ada di Chromium, jadi jangan diandalkan.
  - Sumber: [Base UI Drawer](https://base-ui.com/react/components/drawer),
    [MDN viewport meta](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport) — V.
- **Tombol Back Android**: dialog Base UI bukan `<dialog>` native, dan `CloseWatcher` belum
  Baseline, sehingga Back meninggalkan route alih-alih menutup dialog. Karena itu:
  - Form create dan edit di dialog atau drawer menyimpan status bukanya di URL (`?new=task`,
    `?edit=objective`) lewat TanStack Router. Back menutup form, link langsung berfungsi, dan
    refresh tidak menghilangkan konteks.
  - Konfirmasi (`AlertDialog`) tidak masuk URL.
  - Sumber: [MDN CloseWatcher](https://developer.mozilla.org/en-US/docs/Web/API/CloseWatcher) — V.
    Perilaku Base UI saat Back — B, periksa di perangkat Android.
- **Fokus setelah ditutup**: drawer dan sheet yang dibuka dari state, bukan dari komponen
  `Trigger`, memberi `finalFocus` secara eksplisit (mis. elemen yang membukanya). Tanpa trigger,
  iOS Safari tidak mengembalikan fokus ke kontrol pembuka saat drawer ditutup. — Aturan proyek
- **Bisa diinterupsi**: dialog dan drawer bisa ditutup saat animasi buka masih berjalan. Tombol tidak
  dinonaktifkan hanya untuk menutupi masalah timing. Uji dengan membuka dan menutup 5 kali dengan
  cepat, dan menekan Esc di tengah animasi. — P

## Validasi

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Jangan menandai error terlalu dini. Field kosong yang hanya dilewati tidak dianggap error. | Validasi Zod `onBlur` hanya bila field sudah diubah. Validasi semua field `onSubmit`. Setelah field menampilkan error, validasi ulang `onChange` agar error hilang begitu diperbaiki. | [NN/g error message guidelines](https://www.nngroup.com/articles/error-message-guidelines/) | V (validasi ulang saat mengetik: P) |
| Tampilkan error bila `isTouched && !isValid`. Pasang `data-invalid` di `Field` dan `aria-invalid` di kontrol. | Pola resmi shadcn + TanStack Form. `FieldError` menerima issue Standard Schema (Zod). | [shadcn TanStack Form](https://ui.shadcn.com/docs/forms/tanstack-form), [shadcn Field](https://ui.shadcn.com/docs/components/field) | V |
| Error ditulis sebagai teks di dekat field, dengan ikon, bukan hanya warna. Isian user dipertahankan. Bahasanya sopan dan spesifik, tanpa kata "tidak valid" dan tanpa kode teknis. | Contoh: "Masukkan tanggal selesai pada atau setelah tanggal mulai". Lihat [Error field menyebut cara memperbaikinya](ui-messages.md#error-field-menyebut-cara-memperbaikinya). | NN/g, WCAG 3.3.1, 3.3.3 | V |
| Error input dihubungkan ke field (`aria-describedby`). | `FieldError` + `aria-invalid`. `Field` shadcn tidak mengisi `aria-describedby`; `FormField` dan `SelectField` di `src/shared/forms` mengisinya. | WCAG 1.3.1, 4.1.2 | V |

## Error dari API

API mengembalikan error dalam format problem+json (RFC 9457). Tangani setiap jenis sebagai berikut:

1. **`422` dengan `errors[]`**:
   - Petakan setiap `errors[].field` (snake_case, sama dengan nama field request) ke field form
     lewat `form.setFieldMeta` atau `errorMap`.
   - Ambil pesan dari terjemahan berdasarkan `errors[].code`, bukan dari `message`.
   - Tampilkan error untuk field yang tidak ada di form dalam `Alert` di atas form.
   - Pindahkan fokus ke field error pertama.
2. **Ringkasan error** untuk form di route dengan 5 field atau lebih: `Alert` `role="alert"` di
   atas form berisi "2 isian perlu diperbaiki", dengan link ke setiap field (teknik G139,
   WCAG 3.3.1).
3. **`412`**: tampilkan `Alert` di form: "Data ini sudah diubah orang lain sejak Anda membukanya."
   - Isian user tidak dibuang.
   - Tombol **Muat versi terbaru** menimpa form setelah konfirmasi.
   - Tombol **Salin isian saya** bisa ditambahkan untuk teks panjang.
4. **`409` idempotency** (request yang sama masih diproses): tunggu, lalu ulangi otomatis dengan key
   yang sama. Tidak ditampilkan ke user kecuali gagal.
5. **`403`, `404`, `429`, `5xx`**:
   - pesan sesuai kode problem;
   - `request_id` ditampilkan kecil dan bisa disalin ("Kode: 01J…");
   - `429` menampilkan waktu tunggu dari `Retry-After`.

Aturan `Idempotency-Key`:

- Satu key per percobaan submit dari satu isi form.
- Retry otomatis dan klik ulang saat pending memakai key yang sama.
- Key baru dibuat setelah sukses, atau setelah user mengubah isian. Bila key lama dipakai dengan
  payload berbeda, API membalas `422`.

## Perubahan belum tersimpan

- Form di route memakai penjaga navigasi TanStack Router (`useBlocker`, lewat
  `DiscardChangesGuard` di `src/shared/overlays`) dan
  `beforeunload` bila form sudah diubah. Halaman yang isinya bergantung pada divisi aktif juga mendaftarkan
  `guardSwitch` (`src/app/shell/switch-guard.ts`), sehingga mengganti divisi menampilkan dialog yang sama, mis. di
  [KPI saya](screen-patterns.md#kpi-saya). Editor knowledge menyimpan otomatis dan hanya menahan
  navigasi bila simpan gagal (lihat [Simpan otomatis dan versi per sesi](screen-patterns.md#simpan-otomatis-dan-versi-per-sesi)).
- Dialog atau drawer yang sudah diubah meminta konfirmasi **Buang perubahan?** saat ditutup lewat
  Esc, overlay, swipe, atau Back.

## Pola simpan

### Satu model simpan per jenis kontrol

- **Lakukan**: switch dan select tunggal langsung berlaku tanpa Simpan. Field teks, kelompok
  checkbox, dan kelompok radio memakai Simpan eksplisit. Menutup form yang berubah meminta
  konfirmasi (lihat [Perubahan belum tersimpan](#perubahan-belum-tersimpan)). Pengecualian: pilihan
  di pengaturan organisasi yang berdampak luas (zona waktu, masa retensi log audit) memakai Simpan dan
  peringatan sebelum disimpan (lihat
  [Peringatan sebelum perubahan organisasi yang berdampak luas](navigation-pages-and-settings.md#peringatan-sebelum-perubahan-organisasi-yang-berdampak-luas)).
- **Jangan**: mencampur kontrol
 yang langsung berlaku dan yang butuh Simpan dalam satu grup; switch
  yang baru berlaku setelah Simpan.
- **Cek**: ubah switch lalu refresh: nilai tetap. Ubah field teks lalu pindah halaman: konfirmasi
  buang perubahan muncul.
- **Sumber**: [NN/g toggle switch guidelines](https://www.nngroup.com/articles/toggle-switch-guidelines/),
  [Primer saving](https://primer.style/product/ui-patterns/saving/). Microsoft menganggap semua
  pengaturan berlaku seketika, sedangkan Atlassian dan Primer memakai simpan eksplisit; Palemo
  memilih per jenis kontrol.
- **Status**: V

### Satu tombol Simpan per bagian

- **Lakukan**: setiap bagian punya tombol Simpan sendiri dengan label kata kerja dan objek (`Save
  time zone` / `Simpan zona waktu`). Validasi berjalan saat submit, dan error tampil inline.
- **Jangan**: satu Simpan untuk beberapa bagian yang tidak berhubungan; tombol Simpan yang
  dinonaktifkan atau disembunyikan sampai isian valid.
- **Cek**: setiap bagian punya tombolnya sendiri. Pilih Simpan dengan isian salah: error tampil di
  dekat field, dan tombol tetap aktif.
- **Sumber**: [Primer saving](https://primer.style/product/ui-patterns/saving/),
  [Atlassian form](https://atlassian.design/components/form/usage).
- **Status**: V

### Ringkasan pengaturan dengan Ubah per bagian

- **Lakukan**: halaman pengaturan menampilkan nilai sebagai pasangan label-nilai hanya lihat dengan
  tombol **Ubah** per bagian. **Ubah** membuka form yang sudah terisi. Setelah Simpan, tampilan
  kembali ke ringkasan dengan nilai baru. Satu kolom, judul per bagian, lebar maksimum
  ±1000–1100 px.
- **Jangan**: semua bagian dalam mode edit sekaligus; bagian tanpa judul.
- **Cek**: di 1280 px, isi halaman tidak melebar penuh. Ubah satu bagian, simpan, lalu lihat nilai
  baru di ringkasan.
- **Sumber**: [GOV.UK check answers](https://design-system.service.gov.uk/patterns/check-answers/),
  [Microsoft app settings](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings).
- **Status**: V

### Aksi destruktif di bagian terakhir

- **Lakukan**: aksi destruktif (hapus organisasi, hapus token API) dikumpulkan di bagian terakhir
  halaman pengaturan ("Zona berbahaya"), hanya untuk role yang berwenang.
- **Jangan**: tombol hapus di antara pengaturan biasa.
- **Cek**: scroll halaman pengaturan sampai bawah; aksi destruktif hanya ada di bagian terakhir.
- **Sumber**: [Linear teams](https://linear.app/docs/teams),
  [GitHub renaming an organization](https://docs.github.com/en/organizations/managing-organization-settings/renaming-an-organization).
- **Status**: V

## Angka

- **Lakukan**: field angka (nilai awal, target, realisasi, persen) memakai `NumberInput` dari
  `src/shared/forms`: `type="text"`, `inputmode="decimal"`, angka tabular, dan satuan
  opsional ("%"). Teks yang diketik disimpan apa adanya, lalu di-parse dengan `parseDecimal` sesuai
  locale saat submit: `id` memakai koma desimal (`1.234,5`), `en` titik (`1,234.5`).
- **Jangan**: `type="number"`, karena tidak konsisten dengan koma desimal dan membuang input parsial
  seperti `12,`.
- **Detail `NumberInput`**:
  - Field yang boleh negatif punya tombol **±** di perangkat sentuh, karena keypad desimal iOS tidak
    punya tombol minus. Di pointer halus tombol itu disembunyikan.
  - Input memakai `pointer-fine:pl-2.5!`. Input group mengecilkan padding kiri input bila ada addon
    di kiri, dan addon **±** tetap ada di DOM saat disembunyikan, sehingga padding normal dipasang
    ulang di pointer halus.
  - Satuan di kanan memakai `dark:text-foreground`. Warna teks muted di atas latar field mode gelap
    hanya mencapai kontras 4,37:1, di bawah 4,5:1 (WCAG 1.4.3).
- **Cek**: ketik `1.234,5` dalam `id` dan `1,234.5` dalam `en`; nilai yang tersimpan sama.
- **Status**: Aturan proyek
