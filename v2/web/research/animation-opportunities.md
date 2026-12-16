# Riset: peluang animasi di Palemo v2/web

Status: audit read-only, lalu dipakai sebagai dasar implementasi. Dibuat: 2026-12-16.
Metode: skill `find-animation-opportunities` (filosofi "You Don't Need Animations"). Setiap kandidat
melewati empat gerbang: frekuensi, tujuan, kecepatan, fungsi. Aturan proyek yang berlaku ada di
[Gerak dan animasi](../../docs/design/interaction-and-motion.md#gerak-dan-animasi): aksi keyboard
dan aksi yang sering tidak dianimasikan atau paling lama ±100 ms, hanya `transform` dan `opacity`,
easing `--ease-out`.

## Kondisi awal

| Area | Kondisi | Bukti |
|---|---|---|
| Token | `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`, durasi bawaan transisi 100 ms. | `src/styles/theme.css:131-134` |
| Tombol | Sudah ada umpan balik tekan `active:scale-[0.97]` 100 ms, dimatikan dengan `motion-reduce`. | `src/components/ui/button.tsx:6` |
| Utility `press` | Tekan `scale: 0.97` 100 ms untuk elemen non-`Button` (sidebar, halaman terbuka, timer shell). | `src/styles/base.css:224-236` |
| Progres | Bar progres sudah transisi `transform` 200 ms `ease-out`. | `src/shared/display/progress-bar.tsx:41` |
| Data lama saat memuat | Daftar dan tabel meredup dengan `transition-opacity` 150 ms. | `src/shared/data-table/data-table.tsx:208`, `src/features/my-work/components/my-work-page.tsx:377` |
| Spinner tunda | Spinner muncul setelah 300 ms lewat `starting:opacity-0`. | `src/shared/forms/submit-button.tsx:33` |
| Reduced motion | Blok global hanya memendekkan `animation-duration`; **transisi tidak dimatikan**, jadi setiap transisi baru perlu varian `motion-reduce` sendiri. | `src/styles/base.css:155-166` |

Kesimpulan awal: aplikasi sudah dekat dengan benar. Celah yang tersisa adalah perubahan state yang
"melompat" tanpa jembatan, bukan kekurangan dekorasi.

## Bagian 1: peluang yang lolos

| # | Lokasi | Hari ini | Tujuan | Frekuensi | Gerak yang diusulkan |
|---|---|---|---|---|---|
| 1 | `src/features/tasks/board/task-board.tsx:164` (`move`), kartu di `:417` | Setelah drop atau **Pindahkan ke**, kartu hilang dari kolom asal dan muncul seketika di kolom tujuan; mata tidak tahu kartu mana yang baru pindah. State sibuk `opacity-60` juga meloncat. | Konsistensi spasial | Puluhan per hari bagi koordinator; aksi pointer | Hanya kartu yang baru dipindah: `@starting-style { opacity: 0; scale: 0.96 }` → `opacity: 1; scale: 1`, `transition: opacity 200ms var(--ease-out), scale 200ms var(--ease-out)`. Saat rollback kartu kembali dengan gerak yang sama. `opacity` sibuk dan drag ikut transisi 200 ms yang sama. Reduced motion: hanya fade, tanpa `scale`. |
| 2 | `src/features/tasks/board/board-view.tsx:22`, `src/features/objectives/components/division-kpis-page.tsx` (`item`) | Kontrol segmen **List / Board** dan **List / By period** tidak punya state tekan; latar dan bayangan item aktif berganti seketika. | Umpan balik, indikasi state | Beberapa kali per hari | `transition-property: scale, background-color, color, box-shadow; 100ms var(--ease-out)`, `:active { scale: 0.97 }`. Reduced motion: tanpa `scale`. |
| 3 | `src/shared/detail/detail-info.tsx:104`, `src/shared/data-table/collapsible-filters.tsx:77,186`, `src/features/objectives/components/division-statements.tsx:185`, `src/features/objectives/components/kpi-tasks.tsx:157,…`, `src/features/reviews/components/review-detail-page.tsx:60` | Chevron berputar, tetapi panel muncul seketika (`hidden` atau render bersyarat). | Mencegah perubahan mendadak | Sesekali | Hanya saat dibuka oleh user (bukan saat halaman dimuat terbuka): `@starting-style { opacity: 0; translate: 0 -4px }`, `transition: opacity 150ms var(--ease-out), translate 150ms var(--ease-out)`. Menutup tetap seketika (keluar lebih cepat dari masuk). Tinggi tidak dianimasikan (aturan proyek: hanya `transform` dan `opacity`). Reduced motion: hanya fade. |

Catatan: semua durasi di bawah 250 ms dan tidak menghalangi interaksi; elemen bisa diklik selama
transisi. Transisi CSS (bukan keyframe) dipakai agar pemicu cepat berulang mengubah arah tanpa
melompat.

## Bagian 2: kandidat yang ditolak

| Lokasi | Kandidat | Gerbang yang menolak |
|---|---|---|
| `src/components/ui/checkbox.tsx:24`, `src/features/tasks/components/checklist-item-row.tsx` | Animasi centang (indikator `scale` masuk) dan baris checklist yang bertambah. | **Frekuensi.** Centang checklist adalah aksi paling sering di aplikasi; item baru ditambah dengan Enter (keyboard). Aturan proyek: tidak dianimasikan. Indikator tetap `transition-none`. |
| `src/features/tasks/components/checklist-item-row.tsx:51`, `src/features/knowledge/components/knowledge-linked-targets.tsx` | Animasi keluar saat item checklist dihapus atau tautan knowledge dilepas. | **Fungsi.** Animasi keluar menahan elemen di DOM setelah data berubah; toast **Urungkan** sudah menjadi jembatan state. Biaya dan risiko lebih besar dari manfaat. |
| `src/features/time-tracking/`, keputusan review berurutan | Gerak saat timer mulai/berhenti dan saat keputusan review. | **Frekuensi.** Disebut eksplisit di pedoman sebagai aksi sering; cukup umpan balik tekan yang sudah ada. |
| Pergantian route, tab strip **Halaman terbuka** (`src/app/workspace-tabs/`) | Transisi halaman atau tab. | **Frekuensi.** Navigasi inti 100+ kali per hari dan sering lewat keyboard. Tidak pernah dianimasikan. |
| `src/shared/data-table/`, `src/features/dashboard/components/stat-tile.tsx` | Baris tabel masuk bertahap saat filter, sort, atau **Muat lagi**; angka dashboard yang menghitung naik. | **Fungsi.** Data yang sedang dibaca tidak boleh bergerak demi gaya; peredupan `aria-busy` yang ada sudah cukup. |
| `src/shared/async/empty-state.tsx` | Ilustrasi atau gerak di state kosong. | **Fungsi.** Alat kerja harian; state kosong adalah label dan aksi, bukan momen perayaan. |
| `src/components/ui/` overlay, toast | Gerak buka dan tutup overlay. | Di luar cakupan: milik thread A (`/interrupt-ui`). |

## Bagian 3: putusan

Antarmuka ini hanya butuh sedikit gerak tambahan. Umpan balik tekan, peredupan saat memuat, dan
spinner tunda sudah benar. Peluang dengan daya ungkit terbesar adalah **#1, kartu kanban yang baru
dipindah**: tanpa jembatan, user harus mencari kartunya di kolom tujuan. #2 dan #3 adalah
penghalusan kecil yang konsisten dengan tombol. Semua usulan memakai `--ease-out`, tetap di bawah
250 ms, dan tidak menyentuh aksi keyboard yang sering.

## Implementasi

Semua gerak memakai varian Tailwind (`starting:`, `motion-safe:`, `motion-reduce:`) dan utilitas
`ease-out`, yang di proyek ini menunjuk ke `--ease-out` (`src/styles/theme.css:131`). Tidak ada
token, keyframe, atau library baru, jadi `src/styles/motion.css` tidak diperlukan. Kelas bersama ada
di `src/shared/lib/motion.ts`.

| # | Perubahan | Diukur di browser (Chrome headless, 2026-12-16) |
|---|---|---|
| 1 | `task-board.tsx`: state `moved` diisi id kartu sebelum `moveInCache`; hanya kartu itu yang memakai `enterAfterMove`. Kartu memakai `transition-[opacity,scale] duration-200 ease-out`. | Kartu di kolom tujuan: 9 ms `opacity 0, scale 0.96` → 136 ms `0.96, 0.9997` → 252 ms `1, none`. Reduced motion: hanya `opacity`, `scale` tetap `none`. Kartu lain tidak bergerak saat papan dimuat. |
| 2 | `board-view.tsx`, `division-kpis-page.tsx`: item segmen memakai `segmentItemMotion`. | `transition-property: scale, background-color, color, box-shadow; 0.1s cubic-bezier(0.23, 1, 0.32, 1)`. |
| 3 | `detail-info.tsx`, `kpi-tasks.tsx` (dua panel), `division-statements.tsx`, `review-detail-page.tsx`, `collapsible-filters.tsx` (ponsel dan desktop): panel memakai `revealOnOpen`. Panel yang bisa terbuka saat dimuat (`defaultOpen`, tautan `#kpi-…`) baru memakai kelas itu setelah user menekan tombolnya. | Buka **Info**: 1 ms `opacity 0, translate 0 -4px` → 139 ms `1, ≈0` → 189 ms `none`. Tutup: langsung `display: none`. |
