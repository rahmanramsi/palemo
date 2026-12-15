# Pola interaksi

Bagian ini menetapkan perilaku dasar kontrol: ukuran target, perilaku di ponsel, umpan balik,
konfirmasi, dan tooltip.

## Target sentuh

- Batas wajib semua target: 24×24 CSS px (WCAG 2.5.8, AA).
- Target utama di ponsel berukuran **44×44 px**: item bottom nav, tombol aksi, checkbox checklist
  termasuk area labelnya, dan tombol timer. Ukuran ini setara WCAG 2.5.5 (AAA) dan default Apple;
  bukan kewajiban WCAG AA.
- Rujukan platform: Apple default 44×44 pt, minimum 28×28 pt, dengan padding ±12 pt di sekitar
  elemen berbingkai; Android minimal 48×48 dp.
- Ikon kecil (aksi baris, tutup chip) minimal 24×24 px dengan jarak antartarget yang cukup.
- Di perangkat sentuh, tambah padding dengan varian `pointer-coarse:`.

Sumber: [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html),
[Apple HIG accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility),
[Android accessibility](https://developer.android.com/guide/topics/ui/accessibility/apps),
[Tailwind pointer-coarse](https://tailwindcss.com/docs/hover-focus-and-other-states) — V.

## Perilaku seperti aplikasi native di ponsel

| Aturan | Status |
|---|---|
| Hover hanya untuk perangkat yang bisa hover. Varian `hover:` Tailwind 4 sudah otomatis dibungkus `@media (hover: hover)`. | V ([Tailwind states](https://tailwindcss.com/docs/hover-focus-and-other-states), [MDN hover](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/hover)) |
| Tinggi layar penuh memakai `dvh` atau `svh`, bukan `100vh` (`vh` = `lvh`). Didukung Chrome 108, Firefox 101, Safari 15.4. | V ([MDN length](https://developer.mozilla.org/en-US/docs/Web/CSS/length)) |
| Font input ≥ 16 px di ponsel agar iOS Safari tidak zoom saat fokus. Tidak ada dokumen resmi WebKit; perilaku ini dikonfirmasi banyak laporan developer. Jangan mengatasinya dengan `maximum-scale=1`, karena merusak zoom (WCAG 1.4.4). Aturan `@media (pointer: coarse)` ini ada di `src/styles/base.css` di luar `@layer`, karena style tanpa layer menang atas utilitas Tailwind seperti `text-sm`. | S |
| Kontainer scroll di dalam sheet atau drawer memakai `overscroll-behavior: contain` agar scroll tidak bocor ke halaman dan pull-to-refresh tidak terpicu. | V ([MDN overscroll-behavior](https://developer.mozilla.org/en-US/docs/Web/CSS/overscroll-behavior)) |
| Highlight tap bawaan dihilangkan (`-webkit-tap-highlight-color: transparent`), tetapi state `:active` sendiri tetap disediakan. | P |
| Tombol bereaksi saat ditekan: `active:scale-[0.97]`, dimatikan dengan `motion-reduce`. | P |

## Umpan balik dan loading

| Situasi | Pola | Sumber | Status |
|---|---|---|---|
| Aksi apa pun | State tekan langsung muncul (< 100 ms). | NN/g, `specs/05-security-performance-standards.md` | V |
| Mutasi > 300 ms | Tombol menampilkan "Menyimpan…" dan spinner kecil yang baru muncul setelah 300 ms. Klik kedua diabaikan (`aria-disabled`; fokus tidak hilang). Animasi berulang untuk proses < 1 detik mengganggu, jadi spinner ditunda. | `specs/05-security-performance-standards.md`, NN/g | V |
| Muat halaman pertama (struktur diketahui) | Skeleton berisi placeholder konten, bukan frame kosong. Tanpa indikator bila < 1 detik; skeleton atau spinner untuk 2–10 detik; progress bar bila > 10 detik. | [NN/g skeleton screens](https://www.nngroup.com/articles/skeleton-screens/) | V |
| Muat satu modul (kartu dashboard) | Spinner kecil di dalam kartu, atau skeleton seukuran kartu. | idem | V |
| Ganti halaman, filter, atau sort | Data lama tetap tampil dan diredupkan, dengan `aria-busy="true"`, tanpa skeleton. | TanStack Query | V |
| Proses panjang (impor, laporan) | Progress bar persen, dengan tombol batal bila bisa. | NN/g | V |

Skeleton, spinner, dan progress bar menghormati `motion-reduce`: animasi kilau dimatikan.

## Konfirmasi dan urungkan

Urungkan lebih baik daripada konfirmasi bila aksinya bisa dibalik. Konfirmasi hanya untuk aksi
berdampak besar yang tidak bisa dibalik, karena konfirmasi yang terlalu sering membuat orang
menyetujui tanpa membaca. Label tombol konfirmasi menyebut hasilnya ("Tolak task"), bukan
"Ya" atau "Tidak".
[NN/g confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/) — V.

| Aksi | Pola |
|---|---|
| Centang checklist, ubah urutan, ubah filter | Langsung berjalan, tanpa konfirmasi dan tanpa toast. |
| Hapus item checklist, lepas tautan knowledge | Langsung berjalan, dengan toast **Urungkan**. |
| Hapus task, item knowledge, objective, atau KPI | `AlertDialog` yang menyebut nama objek dan berisi "Tindakan ini tidak bisa dibatalkan." API tidak menyediakan pemulihan. |
| Arsipkan divisi | `AlertDialog`, lalu toast **Urungkan**. Divisi yang diarsipkan bisa dipulihkan. |
| Nonaktifkan user, ubah role | `AlertDialog` yang menyebut nama user dan dampaknya. User tidak dihapus. |
| Ajukan review | `ConfirmDialog` "Ajukan TASK untuk review?" yang menyebut jumlah item checklist yang masih terbuka, menyatakan bahwa detail dan checklist tidak bisa diubah selama review, dan berisi catatan opsional untuk reviewer (paling banyak 4000 karakter). Error tetap ditampilkan di dalam dialog. |
| Setujui atau tolak review | `AlertDialog` yang menyebut bahwa review berikutnya akan terbuka. Keputusan review bersifat append-only dan tidak bisa diurungkan. Fokus awal pada opsi yang tidak destruktif. |
| Keluar dari form dengan perubahan belum tersimpan | `AlertDialog` "Buang perubahan" / "Lanjut mengedit". |

Toast yang berisi aksi memakai `timeout` lebih panjang dari bawaan 5 detik: 8 detik untuk
**Urungkan** pada checklist dan tautan knowledge serta untuk **Buka task**; 10 detik untuk arsip
divisi dan penutupan tab di **Halaman terbuka**. Toast Base UI berhenti menghitung saat di-hover,
mendapat fokus, atau saat jendela kehilangan fokus. Dasarnya WCAG 2.2.1 (Timing Adjustable, A), yang
berlaku untuk aksi berbatas waktu. — S

Toast memakai komponen Toast shadcn (primitif Base UI) dari `src/components/ui`. Jangan menambah
`sonner` atau `vaul`.


## Tooltip

- Tooltip bukan satu-satunya tempat info penting. Tooltip tidak berfungsi di layar sentuh dan
  harus muncul juga saat fokus keyboard.
  [NN/g tooltip guidelines](https://www.nngroup.com/articles/tooltip-guidelines/) — V.
- Tombol yang hanya berisi ikon tetap punya `aria-label`; tooltip hanya tambahan.
- Tooltip pertama muncul setelah jeda. Bila satu tooltip sudah terbuka, tooltip di sebelahnya
  langsung muncul tanpa animasi. — P. Base UI `Tooltip.Provider` mendukungnya lewat `timeout`;
  aplikasi saat ini hanya memasang `delay` 400 ms di sidebar. — B

- Aturan atau penjelasan yang perlu dibaca di layar sentuh memakai popover **?** yang bisa dibuka
  dengan tap dan keyboard (lihat [Penjelasan sistem bukan teks permanen](ui-writing.md#penjelasan-sistem-bukan-teks-permanen)).


## Gerak dan animasi

| Aturan | Penerapan | Sumber | Status |
|---|---|---|---|
| Durasi sebagian besar animasi 100–400 ms. Umpan balik kecil ±100 ms. Modal dan perubahan layar besar 200–300 ms. Animasi masuk sedikit lebih lama dari keluar. 500 ms sudah terasa lambat. | Token: `--dur-fast: 100ms` (tekan, toggle), `--dur-base: 200ms` (popover, dropdown), `--dur-slow: 300ms` (dialog, sheet, drawer masuk). Keluar ±200 ms. | [NN/g animation duration](https://www.nngroup.com/articles/animation-duration/) | V |
| Easing `ease-out` untuk UI; jangan `ease-in`. Kurva `cubic-bezier(0.23, 1, 0.32, 1)`. Dropdown di bawah 300 ms. | Token `--ease-out`. | — | P |
| Animasi menurut frekuensi: aksi yang sering (centang checklist, keputusan review berurutan, mulai dan hentikan timer, pintasan keyboard) tidak dianimasikan atau cukup ±100 ms. Aksi keyboard tidak dianimasikan. | — | — | P |
| Hanya animasikan `transform` dan `opacity`. Jangan memakai `transition: all`. `will-change` hanya bila terlihat pergeseran 1 px. Animasi `blur()` di bawah 20 px. | — | web.dev optimize CLS (transform): V. Sisanya P. | V, P |
| Popover tumbuh dari pemicunya (`transform-origin`). Modal tetap di tengah. | Base UI menyediakan variabel origin. | — | P |
| `prefers-reduced-motion`: gerak dimatikan atau diganti fade. Spinner tidak berputar. | Varian Tailwind `motion-reduce` dan `motion-safe`. | [WCAG 2.3.3 C39](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html), [Tailwind states](https://tailwindcss.com/docs/hover-focus-and-other-states) | V |
| Animasi bisa diinterupsi. Transisi CSS (`data-starting-style` dan `data-ending-style` Base UI) lebih baik daripada keyframe untuk buka dan tutup. | — | — | P |
