# Checklist review

Layar tidak diuji dengan unit test (lihat
[0005](../decisions/0005-unit-test-web-hanya-logika-murni.md)). Setiap perubahan layar diperiksa
dengan:

- `bun run typecheck`, `bun run lint`, dan build produksi sesuai
  [README web](../../apps/web/README.md#verifikasi);
- journey role yang terdampak di [katalog journey](../journeys/README.md), yang harus berhasil dari halaman
  awal role tanpa mengetik URL;
- checklist umum dan checklist per layar di bawah.

Setiap aturan di dokumen ini juga punya baris **Cek** sendiri. Untuk perubahan di satu area, jalankan
baris **Cek** dari bagian yang terdampak:
[Navigasi dan arsitektur informasi](navigation.md#navigasi-dan-arsitektur-informasi),
[Form dan field](forms.md#form-dan-field), [Komponen field dan picker](fields-and-pickers.md#komponen-field-dan-picker),
[Halaman detail](detail-pages.md#halaman-detail), dan [Penulisan UI](ui-writing.md#penulisan-ui).

## Checklist umum

Ukuran layar dan mode:

- Ponsel 360 px (DevTools device mode, ditambah satu ponsel nyata iOS atau Android), desktop
  1280 px, dan lebar 320 px (WCAG 1.4.10: tanpa scroll horizontal, kecuali di dalam tabel).
- `en` dan `id`, serta mode terang dan gelap.

Keyboard dan fokus:

- Tab dari awal halaman:
  - tautan **Lewati ke konten** tampil;
  - semua kontrol tercapai dengan urutan logis;
  - ring fokus selalu terlihat dan tidak tertutup footer sticky.
- Dialog, drawer, dan sheet:
  - Esc menutup;
  - fokus kembali ke pemicu;
  - tombol Back Android menutup form yang statusnya di URL.

Kontras:

- Teks baru dicek dengan color picker DevTools. Token dari [Warna dan token](foundations.md#warna-dan-token)
  tidak perlu dicek ulang. Warna hex baru tanpa token tidak diterima.

Layout shift dan responsivitas:

1. Di DevTools › Rendering, aktifkan **Layout Shift Regions**, throttling Slow 4G, dan matikan cache.
2. Muat halaman, ganti halaman tabel, dan ganti bahasa. Tidak boleh ada area biru yang
   berkedip di luar interaksi.
3. Di panel Performance (live metrics), pastikan CLS ≤ 0.1 dan INP ≤ 200 ms untuk interaksi yang
   dicoba.

Spacing (lihat [Spacing](foundations.md#spacing)):

- Jarak antar section halaman 24 (`gap-6` di parent), tanpa `mb-*`/`mt-*` atau margin negatif
  untuk ritme.
- Kartu daftar `p-3` dengan jarak `gap-2`; kartu konten `p-4` dengan jarak `gap-3`.
- Teks sel pertama dan terakhir tabel berbingkai berjarak 16 dari bingkai.
- Field form berjarak 20; toolbar ke isi 16; judul section ke isi 12.

Tampilan dan teks:

- Zoom browser 200%: tidak ada teks terpotong (WCAG 1.4.4).
- Bookmarklet text spacing (WCAG 1.4.12): tidak ada teks terpotong.
- Emulasi `prefers-reduced-motion: reduce`: tidak ada gerak geser atau skala.

Data dan error:

- Data terburuk (lewat data dev atau seed): — P
  - nama sangat panjang dan email tanpa spasi;
  - nama satu huruf;
  - field opsional kosong;
  - jumlah besar (1.234 task);
  - daftar kosong;
  - angka ekstrem (bobot 1% dan 100%).
- Mode offline atau error (DevTools › Network › Offline, atau blokir request):
  - error tampil dengan `request_id` dan tombol **Coba lagi**;
  - isian form tidak hilang.
- Konsol bersih, dan tidak ada error yang dilaporkan ke `/client-errors`.

## Checklist kejelasan layar

Jalankan di 360 px dan 1280 px dengan role utama layar. Dasar dan sumber setiap butir ada di
[riset kejelasan layar](../../apps/web/research/ux-clarity-principles.md#checklist-per-layar).

1. Tujuan layar tercatat di [rencana web](../plans/web-screen-map.md) dan bisa ditebak dari `<h1>`.
2. Paling banyak satu tombol primary per tampilan; dialog atau sheet boleh punya satu sendiri.
3. Paling banyak tiga tombol di header atau toolbar; aksi lain di **Lainnya**.
4. Paling banyak lima pilihan utama di area konten; filter ada di satu tombol **Filter**. Halaman
   memakai `PageFrame` ([Satu susunan halaman](navigation-pages-and-settings.md#satu-susunan-halaman)).
5. Setiap aksi tercapai dalam dua pembukaan; aksi harian di tingkat pertama.
6. Satu area dominan, paling banyak tiga ukuran teks, tanpa kartu di dalam kartu.
7. Tabel paling banyak 7 kolom di 1280 px; kolom pertama adalah tautan ke record.
8. Navigasi aktif, `<h1>`, dan breadcrumb terlihat saat dibuka dari tautan langsung.
9. Setelah aksi utama ada satu jalan lanjut.
10. Badge hanya untuk pengecualian; satu **?** per konsep.
11. Beranda: item teratas bisa ditindak, paling banyak 5 angka, dan setiap angka bisa diklik.
12. Teks berupa label dan nilai, istilah dari [glosarium](glossary.md#glosarium), tanpa kata Inggris di `id`.

Journey mencatat pelanggaran butir 2 dan **?** ganda di `screen-budget.jsonl` setiap langkah
(`journeys/lib/screen-budget.ts`). Catatan ini tidak menggagalkan journey; periksa setelah setiap
run journey.

## Checklist per layar

| Layar | Cek tambahan |
|---|---|
| Shell dan navigasi | Item rail sesuai role ([Navigasi](navigation.md#shell-dan-navigasi-utama)). Tepat satu item aktif dengan `aria-current`. Safe area di iPhone. Di 360 px tidak ada bottom nav dan header; **Buka navigasi** membuka laci dari kiri dengan focus trap dan Esc, dan laci tertutup saat route berpindah. Di tablet, panel awalnya tertutup, bisa disembunyikan, rail tetap tampil, dan state panel bertahan setelah reload. Mulai `lg`, panel Work selalu tampil di **Tugas**, **Kotak masuk**, dan **Proyek**, halaman lain lebar penuh, dan rail serta panel tidak bisa diciutkan. Fokus pindah ke `<h1>` saat pindah route. Tidak ada lonceng. Nama aksesibel badge Antrean review dan KPI saya menyebut angka sekali. Titik di **Buka navigasi** dan pemilih divisi punya teks untuk pembaca layar dan hilang saat hal terakhir selesai. |
| Terakhir dibuka | Menu akun berisi paling banyak 6 halaman di 360 px dan 1280 px, tanpa halaman yang sedang dibuka. Daftar bertahan setelah reload, berbeda per divisi aktif, dan kosong setelah keluar. |
| Tugas | Filter (`due`, `pic`, `label`, `project`, `q`) tersimpan di URL (refresh dan Back). View **Ditugaskan ke saya** di panel Work punya kondisi tetap PIC = pemirsa yang tidak bisa dihapus atau diperluas lewat filter, dan tidak ada tombol tekan **Ditugaskan ke saya** di baris filter. Kartu tidak melompat saat data datang. Tenggat sesuai locale. Pengingat KPI hanya tampil bila ada KPI yang perlu diperbarui, dan tidak ada daftar KPI. |
| KPI saya | Tahun tersimpan di URL (`year`, tahun berjalan tidak ditulis) dan terbawa ke Kinerja dan Divisi. **Perlu diisi** di paling atas, satu baris per KPI dan periode, sama di tahun mana pun. Baris tidak bergeser saat pesan isian muncul. Baris yang gagal tetap berisi angkanya, dan mencoba lagi tidak membuat nilai kedua. **Simpan** terlihat di 360 px dan tidak menutupi baris yang fokus. |
| Detail task | Footer sticky tidak menutupi field yang fokus. Alasan revisi terlihat tanpa scroll. **Ajukan review** tidak terkirim dua kali bila ditekan dua kali (tab Network: satu `Idempotency-Key`). Dengan mouse, **+** dan gagang blok deskripsi ada di kiri barisnya di semua lebar, dengan panel terbuka atau tertutup. Setiap isian diubah di tempatnya tanpa menggeser halaman, dan **Urungkan** bisa dipilih saat panel task terbuka. |
| Timer | Hanya bila timer ditampilkan lagi ([0058](../decisions/0058-dua-belas-pemangkasan-fitur.md#disembunyikan-sementara)). Angka tidak bergetar (tabular). Mulai di tab A terlihat di tab B setelah fokus. Pembaca layar tidak membacakan setiap detik. Bar tidak menggeser konten saat aplikasi dimuat. |
| Antrean review dan keputusan | Catatan wajib untuk minta revisi dan tolak ditandai sebelum dikirim. Setujui dan tolak meminta konfirmasi, dengan fokus awal di opsi yang tidak destruktif. Setelah keputusan, task berikutnya yang menunggu terbuka; bila task dibuka dari papan, halaman tetap di task itu. Lama menunggu tanpa warna merah. |
| Divisi, objective, KPI | Editor bobot: total tampil sebagai teks; Simpan dengan total ≠ 100 memfokuskan error. Realisasi otomatis tidak bisa diedit dan berlabel teks. |
| Dashboard | Angka sama dengan respons API (bandingkan di Network). Badge Terlambat berisi teks dan ikon. Grafik punya padanan teks dan dimuat secara lazy (cek chunk di Network). |
| Project dan project baru | Filter di URL. Perubahan belum tersimpan memicu penjaga navigasi. |
| Tabel (Pengguna, Log audit, Proyek) | Header `th scope`, `aria-sort` hanya di kolom aktif, dan caption ada. **Sebelumnya** dan **Berikutnya** benar setelah refresh di halaman 3 (cursor di URL). Ganti filter kembali ke halaman 1. Data lama redup saat memuat. Judul baris adalah tautan dan bisa dibuka di tab baru (klik tengah). |
| Form dialog dan drawer (ponsel) | Keyboard virtual tidak menutupi field aktif. Input tidak memicu zoom iOS. Drawer bisa ditutup dengan X, geser, Esc, dan Back. Tidak ada modal bertumpuk. |
| Organisasi dan user | Ubah role meminta konfirmasi. Email panjang terpotong rapi dan tampil lengkap di detail. |
| Knowledge | Konten berbahaya tidak dieksekusi. Editor dimuat secara lazy. Panjang baris bacaan ±65ch. |
| Pengaturan saya | Ganti bahasa langsung berlaku tanpa reload dan tersimpan di server (tetap setelah refresh). Ganti tema tanpa flash saat reload. |

## Lampiran: menghitung ulang kontras

Rumus WCAG yang dipakai:

- luminans relatif `0.2126 R + 0.7152 G + 0.0722 B` setelah linearisasi sRGB;
- rasio kontras `(L1 + 0.05) / (L2 + 0.05)`.

Overlay alpha dicampur di sRGB, mis. item aktif sidebar `#ffffff12`. Perbaikan dicari dengan
menggeser lightness HSL sampai ambang tercapai. Setiap kali token berubah, cek ulang setiap pasangan
`*-foreground` dengan color picker DevTools atau skrip yang sama.
