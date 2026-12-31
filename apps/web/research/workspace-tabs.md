# Riset: Workspace Tabs (halaman terbuka di dalam aplikasi) untuk Palemo web

Status: riset, belum keputusan. Dibuat: 2026-12-12.
Konteks: aplikasi lama punya tab strip "halaman terbuka" di bawah header (`apps/web/src/App.tsx`).
`apps/web/PLAN.md` §4 (peta layar) belum memuatnya. Keputusan yang relevan: W3 (TanStack Router
file-based, `autoCodeSplitting`, search params Zod), W8 (state = URL + state lokal + Context kecil),
W10 (Lingui en/id), W11 (mobile-first), W12 (tanpa tes), W13 (typecheck/lint/build). Aturan
`specs/05-security-performance-standards.md`: tanpa secret di browser storage (baris 55), ambang
review +30 kB gzip pada initial bundle (baris 96). Aturan UX proyek: copy UI berupa label singkat,
bukan kalimat penjelasan.

v2 adalah **penulisan ulang tanpa kompatibilitas** (`apps/api/PLAN.md:8-13`). Aplikasi lama hanya
dipakai sebagai referensi tentang apa yang dipertahankan dan apa yang tidak boleh diulang. Tidak ada
migrasi data `user_workspace_states`, tidak ada endpoint lama yang dipertahankan.

Cara verifikasi:
- Fakta repo dikutip `path:line` dan dibaca langsung pada 2026-12-12 (sumber primer).
- Fakta produk dan standar dikumpulkan oleh enam catatan peneliti pada 2026-12-12 (dokumentasi resmi,
  kode sumber publik, PDF resmi). Beberapa halaman vendor menolak fetch otomatis (Salesforce Help,
  Apple/Material yang dirender JS); sumber pengganti disebut di tiap baris.
- Versi: `react` 19.3.1, `@tanstack/react-router` 1.171.0, `@tanstack/react-query` 5.108.7
  (npm registry, sama dengan `apps/web/package.json`).

Label bukti:
- **[resmi]** = dibaca dari dokumentasi, spesifikasi, release notes, atau kode sumber pemilik produk.
- **[sekunder]** = dari forum, blog pihak ketiga, mirror, atau ringkasan hasil pencarian (halaman
  aslinya tidak terbaca).
- **[inferensi]** = kesimpulan penulis dari fakta yang dikutip; bukan pernyataan sumber.
- **[belum diverifikasi]** = tidak ditemukan atau tidak bisa dibaca di sumber primer hari ini.

---

## Ringkasan

| # | Topik | Rekomendasi | Keyakinan |
|---|---|---|---|
| 1 | Perlu atau tidak | Fitur **opsional, desktop (≥ `lg`) saja**. Nilainya ada pada pengguna yang bolak-balik di antara beberapa record (supervisor/manager: review, project, KPI). Bukan pengganti navigasi atau Back | Sedang |
| 2 | Model | **Tab = URL** (route + params + search tervalidasi Zod). Tidak menyimpan snapshot state halaman | Tinggi |
| 3 | Buka/ganti | Navigasi biasa (sidebar, link, Back) **mengganti URL tab aktif**, seperti browser. Tab baru hanya lewat aksi eksplisit "Buka di tab". Ctrl/Cmd‑klik dan klik tengah **tetap milik browser** | Sedang–Tinggi |
| 4 | Dedup | Kunci `routeId + params` (tanpa search). "Buka di tab" untuk entitas yang sudah terbuka → fokus tab itu | Tinggi |
| 5 | Batas | 8 tab (konstanta klien, bukan setting tenant di v1). Saat penuh: tutup tab **LRU yang tidak di-pin, tidak aktif, dan bersih**; bila tidak ada, tolak dengan toast "Batas 8 tab" | Sedang |
| 6 | Persistensi | **`sessionStorage` per tab browser**, key per tenant+user, isi hanya `routeId/params/search` yang di-allowlist; **tanpa judul**. Endpoint server ditunda (desain aditif disiapkan di §8.5) | Sedang |
| 7 | ARIA | `<nav aria-label>` + daftar `<a href>` + `aria-current="page"`; tombol tutup **saudara** link. **Bukan** `role=tablist` | Tinggi |
| 8 | Keyboard | Tab/Shift+Tab; panah kiri/kanan sebagai tambahan di strip; Delete menutup tab yang fokus. Tanpa pintasan global di v1; jangan Ctrl/Cmd+W, T, Tab, 1–9 | Sedang |
| 9 | State halaman | URL + cache TanStack Query + scroll restoration router. **Tanpa `<Activity>`** di v1 | Sedang |
| 10 | Form kotor | Tab ditandai `•`; menutup tab kotor memakai dialog "Buang perubahan?" yang sama dengan blocker router | Tinggi |
| 11 | Ponsel | Tab strip **tidak ditampilkan** di bawah `lg`. Opsi lanjutan: baris "Halaman terbuka" di sheet Lainnya | Sedang–Tinggi |
| 12 | Bundle | Target ≤ 4 kB gzip di entry; menu tab lazy; **tanpa library DnD**; reorder lewat menu | Sedang |

---

## 1. Implementasi lama (`apps/web/src/App.tsx`)

### 1.1 Fakta

| Aspek | Perilaku lama | Lokasi |
|---|---|---|
| Model | `WorkspaceTab = { id, view: View, label, projectID?, knowledgePage? }`; `View` enum 12 nilai | `apps/web/src/App.tsx:39-58` |
| State tersimpan | `{ tabs, active_tab_id }` | `apps/web/src/App.tsx:67` |
| Tab awal | `overview` | `apps/web/src/App.tsx:177-180` |
| Buka + dedup | `openTab` mencari tab dengan `view` sama; untuk `project-detail`/`project-edit` juga `projectID` sama; draft knowledge baru selalu unik | `apps/web/src/App.tsx:389-417` |
| Posisi & batas | Tab baru disisipkan **di depan** lalu dipotong: `[tab, ...current].slice(0, workspace_tab_limit ?? 8)` → tab paling kanan (tertua) dibuang tanpa pemberitahuan | `apps/web/src/App.tsx:377-388` |
| Reorder | HTML5 drag-and-drop native, tanpa alternatif | `apps/web/src/App.tsx:418-430`, `:855-870` |
| Tutup | Tab terakhir tidak bisa ditutup; tutup tab aktif → tab di kirinya dengan `replaceState` | `apps/web/src/App.tsx:431-443`, `:876` |
| History | `pushState({palemo:{tab}}, "")` **tanpa mengubah URL**; `popstate` mengaktifkan tab atau membuka ulang tab yang sudah ditutup | `apps/web/src/App.tsx:306-326`, `:364-376` |
| Render | Hanya view aktif yang dirender lewat kondisional (`{view === "overview" && …}`), sehingga state lokal dan scroll hilang saat ganti tab. Hanya `KnowledgePanel` yang diberi `key` berbasis `activeTabID` | `apps/web/src/App.tsx:891`, `:965` |
| Persistensi | `GET /api/v1/settings/workspace-tabs` saat muat; `PUT` seluruh daftar, debounce 450 ms, error ditelan `.catch(() => undefined)`, last-write-wins | `apps/web/src/App.tsx:241-245`, `:295-305` |
| Restore | Fallback tab aktif = `restored[length-1]`, padahal tab terbaru ada di depan → yang dipilih tab **tertua** [inferensi] | `apps/web/src/App.tsx:286-289` |
| Judul | `label` diisi judul draft knowledge yang sedang diketik dan judul artikel | `apps/web/src/App.tsx:497-516` |
| ARIA | `div role=tablist` → `button role=tab aria-selected` → `<i role="button" aria-label="Close …">x</i>` **di dalam** button | `apps/web/src/App.tsx:846-888` |

Backend lama (Laravel, hanya referensi): validasi `view` dengan allowlist yang **tidak** memuat
`project-edit`, `project-templates`, `project-template-edit`, padahal frontend memakainya
(`backend/app/Http/Controllers/WorkspaceController.php:61`, `apps/web/src/App.tsx:41-51`). Akibatnya
setiap PUT yang memuat tab itu gagal validasi lalu ditelan diam-diam [inferensi]. Server memotong
N **terakhir** (`array_slice(..., -$limit)`), frontend memotong N **pertama** [inferensi]. Tanpa
audit, tanpa ETag. Batas tenant `workspace_tab_limit` 1..12 default 8 di `tenant_settings`.

Catatan koreksi atas catatan peneliti: satu catatan menyebut "konten diberi key `activeTabID`
(`App.tsx:965`), jadi berpindah tab = remount". Dibaca ulang: `:965` hanya `key` milik
`KnowledgePanel`; view lain tidak di-key, tetapi tetap unmount karena dirender kondisional. Hasil
akhirnya sama (state lokal hilang).

### 1.2 Dipertahankan vs dibuang

| Dipertahankan (ide) | Dibuang |
|---|---|
| Dedup per entitas | URL yang tidak berubah (tanpa deep link, refresh bergantung server) |
| Batas jumlah tab | Membuang tab tertua diam-diam |
| Tab terakhir/jangkar tidak hilang | Enum `view` (v2 memakai `routeId` dari route tree) |
| Persistensi daftar tab | Judul/label disimpan di server dan di `history.state` |
| | PUT last-write-wins tanpa versi, error ditelan |
| | `role=tablist` palsu, tombol tutup bersarang, reorder drag-only |

---

## 2. Penerapan di produk matang

### 2.1 Tabel perbandingan

Singkatan: SF = Salesforce Lightning Console, D365 = Dynamics 365 Copilot Service workspace, ZD =
Zendesk Agent Workspace, JB = JetBrains IDE. "—" = tidak berlaku. "?" = [belum diverifikasi].

| Aspek | SF | D365 | ZD | Odoo 18 | Frappe | SAP Fiori | Postman | VS Code | JB | Chrome/Safari |
|---|---|---|---|---|---|---|---|---|---|---|
| Tab di dalam aplikasi | Ya (workspace + subtab) | Ya (sesi ≤9 × tab ≤10) | Ya (datar) | **Tidak**, breadcrumb di URL | **Tidak** | Hanya pola multi-instance | Ya | Ya | Ya | — (tab browser) |
| Buka / ganti | Selalu tab baru; aturan navigasi per objek | Sumber tertentu → sesi baru; timeline/lookup → tab di sesi aktif | ? | Ganti di tempat; Ctrl+klik/klik tengah → tab browser | Ganti di tempat; Ctrl/Cmd+klik dilepas ke browser | Di tempat; tab browser untuk app non-Fiori | Tab **preview** diganti; bisa diubah ke "selalu tab baru" | Tab preview (miring) diganti | Tab preview opsional | Ctrl/⌘+klik = tab latar |
| Dedup | `focusNavigationItem`, `uid` untuk komponen | ? | ? | — | — | "Named tab" BTP dipakai ulang | Tidak; konflik dideteksi saat simpan | Dipakai ulang dalam grup | ? | Tidak |
| Batas & saat penuh | Tanpa batas keras; opsi unload isi LRU (kecuali kotor/pin, tenggang 30 dtk) | **Tolak**: "Maximum tabs reached…" | Masuk menu overflow (batas: ?) | — | — | ? | ? | Opsional (default mati, 10): tutup LRU, tidak menutup kotor/pin | Default 10: tutup tab tak berubah tertua / jarang dipakai | Tanpa batas; Chrome Memory Saver membuang isi (kecuali pin/form terisi) |
| Pin | Ya; "tutup semua" melewati pin | Sesi Home & anchor tab tak bisa ditutup | Telepon/chat otomatis ke kanan [sekunder] | — | — | — | ? | Ya, di depan, kebal Close Others & batas | Ya; kebal batas & Close Other Tabs | Ya |
| Urutan | Drag (Classic) | ? | Drag, termasuk dari overflow | — | — | — | Drag | Drag; baru di kanan tab aktif | Drag; opsi di akhir/alfabet | Drag; Firefox: dekat tab induk |
| Tutup + pintasan + klik tengah | Shift+x, Shift+w (semua tak-pin) | X + konfirmasi; fokus ke tab kiri | Close all + peringatan kotor | — | — | Close per tab; tutup terakhir → kembali ke asal | Close/Force/Others/All; konfirmasi kotor | ⌘W/Ctrl+F4; klik tengah; fokus ke MRU | Ctrl+F4, klik tengah | Ctrl+W, ⇧⌘T buka lagi |
| Overflow | ? | Diperbaiki 2023 wave 1, rincian ? | Menu overflow | — | — | Tombol scroll + menu semua tab | "Search tabs" | Scroll horizontal; opsi wrap | Satu baris/multi-baris + "Show Hidden Tabs" | Tab menyusut |
| Persistensi | Server per user per app (Idea) [sekunder] | Default hanya Home; "session restore" (preview) | ? | Seluruhnya di URL | Riwayat di memori | Deep link memulihkan halaman | Data di cloud, tab tidak | Lokal | Lokal per proyek [inferensi] | Lokal (sinkron grup di Chrome) |
| Pemulihan reload | Default dipulihkan [inferensi]; bisa dimatikan admin | Hanya Home; session restore memulihkan case/account + tab aplikasinya, fokus ke sesi/tab terakhir | Tab dipulihkan, isi lambat [inferensi] | Dari URL | Hilang | Dari URL | ? | Hot exit | Ya | Ya |
| Ponsel | Console tidak didukung di app mobile [sekunder] | "isn't supported in mobile devices" | ? | — | — | Jangan buka tab baru di mobile | ? | — | Desktop saja | Safari iPhone: tombol Tabs → overview |

### 2.2 Catatan per produk

**Salesforce Lightning Console**
- Record terbuka di workspace tab; record terkait di subtab. Ctrl/Cmd+klik membuka item di workspace
  tab baru [resmi, Salesforce Console Guide Summer '25 hlm. 43 — dibaca dari mirror pihak ketiga,
  jadi status hosting [sekunder]].
- `focusNavigationItem()`: "If a tab is already open for the navigation item, the focus is set on
  the tab"; `uid` mencegah tab ganda untuk komponen kustom [resmi menurut catatan peneliti, Console
  Developer Guide PDF; halaman workspaceAPI 403 saat dicek ulang 2026-12-12 → belum diverifikasi ulang].
- Loaded Console Tab Limit: tab di atas batas "stay open, but they only reload their content when you
  click them"; LRU; tab kotor dan pinned tidak di-unload; tab baru kebal 30 detik [resmi via mirror;
  release note [sekunder]].
- Rekomendasi lama ≤20 primary tab + 10 subtab [sekunder, blog engineering 2017, 403].
- Shift+w menutup semua tab tak-pin; `disableTabClose()` tidak mencegah browser menutup/refresh
  [resmi].
- State console disimpan berkala (~60 detik) sehingga perubahan terakhir bisa hilang saat reload
  [sekunder, known issue]; state server per user per app membuat dua jendela saling timpa
  [sekunder, Idea].

**Dynamics 365 Copilot Service workspace**
- "up to nine sessions and within a session… up to 10 tabs" [resmi, csw-overview].
- Saat penuh: "Maximum tabs reached. Close a tab in this session before opening another." dan API
  `canCreateTab()` [resmi; teks dibaca dari versi fr-fr].
- Shift+klik work item = sesi baru (oc-manage-sessions); Ctrl+klik link = tab aplikasi di sesi aktif
  (oc-manage-applications) [resmi]. Ini **membajak** Ctrl+klik browser.
- Setelah tab ditutup, "focus moves to the next available application tab on the left" [resmi].
- Pindah sesi tidak kehilangan perubahan, tetapi filter/sort subgrid dan custom page kehilangan state
  [resmi].
- Refresh default hanya memuat ulang Home. Session restore (preview) memulihkan case, account, dan tab
  aplikasinya, lalu fokus ke "last session or application tab in view" [resmi, csw-overview, dibaca
  ulang 2026-12-12]. Klaim catatan peneliti "hanya latest updated browser tab, urutan bisa berubah"
  berasal dari halaman enable-session-restore dan **tidak** dibaca ulang [belum diverifikasi].
- "isn't supported in mobile devices" [resmi, csw-overview]. Microsoft juga menyarankan "only one
  browser instance" [resmi] — sinyal bahwa state multi-jendela tidak mereka selesaikan [inferensi].

**Zendesk Agent Workspace**
- Tab berlebih masuk menu overflow; reorder drag termasuk dari overflow; "Close all" memperingatkan
  perubahan yang belum disimpan [resmi, artikel ticket tabs, dicek ulang 2026-12-12]. Alasan "agar
  lebar tab tidak menyusut" tidak tertulis di artikel itu [inferensi].
- Ctrl+Shift+1–9 untuk pindah tab [sekunder: halaman pengumuman 404, isi dari ringkasan pencarian].
- Batas, dedup, pin, persistensi, ponsel: [belum diverifikasi].

**Odoo 18 / Frappe (ERPNext) / SAP Fiori** — ketiganya **tidak** punya tab halaman di dalam aplikasi.
- Odoo menyimpan seluruh breadcrumb di URL sejak 17.2 dan menjadikan "Open link in new tab… middle
  click or CTRL + click" fitur di 18.1 [resmi, release notes + `action_service.js`/`router.js`].
- Frappe melepas Ctrl/Cmd+klik ke browser (`router.js`), tetapi di list view Ctrl+klik baris non-link
  dipakai untuk multi-select — contoh bentrok [resmi, kode sumber]. Permintaan fitur tab di forum
  tidak diimplementasikan [sekunder].
- SAP Fiori: navigasi di tempat; aturan history tegas (entri baru untuk pindah halaman, *replace*
  untuk filter/seleksi); deep link "ideally restores every detail of the page" [resmi, Fiori Design
  Web v1.139]. Pola multi-instance: "Open in Tabs (3)", judul dipotong 25 karakter, `*` untuk
  perubahan, tombol scroll + menu overflow, tutup tab terakhir → kembali ke asal [resmi, v1.154].
  Pola BTP: jangan tawarkan "Open in New Tab" di perangkat mobile; "not recommended to have instance
  tabs inside instance tabs" [resmi menurut catatan peneliti; halaman BTP 403 saat dicek ulang
  2026-12-12 → belum diverifikasi ulang].

**Postman / VS Code / JetBrains**
- Ketiganya memakai **tab preview** (miring) yang diganti oleh pembukaan berikutnya dan menjadi
  permanen saat diedit atau diklik dua kali [resmi: Postman docs, `workbench.contribution.ts`,
  JetBrains help].
- VS Code: `workbench.editor.limit.enabled` default `false`, nilai 10, tutup LRU; editor kotor "are
  never automatically closed but still count" (1.42), kecuali `limit.excludeDirty` (default `false`,
  1.67); `openPositioning` default `right`; `focusRecentEditorAfterClose` default `true` (MRU)
  [resmi, `workbench.contribution.ts` + release notes 1.42/1.67, dicek ulang 2026-12-12].
- VS Code pinned: "always appear first", "do not close when using commands such as Close Others",
  "do not close even if you exceed a set limit" [resmi, release notes 1.46]. Perilaku pinned pada
  Close All tidak disebut di halaman itu [belum diverifikasi].
- JetBrains: "the default tab limit is 10"; pinned "stays open when the tab limit is reached or when
  you use the Close Other Tabs command"; kebijakan "Close unchanged" (tab tertua yang tidak diubah) /
  "Close unused" (paling jarang diubah) [resmi, managing-editor-tabs + settings-editor-tabs].
- Postman web punya opsi "Remove tabs" agar tab browser yang dipakai [resmi]. Tab terbuka **tidak**
  disinkronkan antar perangkat [sekunder, forum].

**Browser (pembanding)**
- Chrome: Ctrl/⌘+klik membuka tab di latar, +Shift membuka dan pindah; Ctrl+W/Ctrl+F4 tutup;
  Ctrl+Shift+T buka lagi [resmi, Chrome shortcuts]. Memory Saver membuang isi tab tidak aktif dan
  memuat ulang saat dibuka, kecuali tab audio/berbagi layar/unduh/form terisi/pinned [resmi].
- Firefox: tab dari link dibuka di sebelah tab saat ini (`relatedAfterCurrent`) [resmi, MDN].
- Safari: pinned tab dibuka ulang otomatis; iPhone memakai tombol Tabs → overview, bukan strip
  [resmi, Apple Support].

### 2.3 Konflik antar catatan dan pilihan

| Konflik | Pilihan di dokumen ini |
|---|---|
| SF dan D365 memakai Ctrl+klik untuk tab **dalam aplikasi**; Odoo, Frappe, SAP, Postman web melepaskannya ke browser | Ikuti yang kedua (kode sumber Odoo/Frappe dan pedoman Fiori [resmi]): Palemo adalah aplikasi web biasa dengan URL; membajak Ctrl+klik merusak "buka di tab browser" |
| Batas: tolak (D365) vs buang LRU (VS Code, JetBrains, SF unload) | LRU tak-pin yang bersih, tolak hanya bila tidak ada kandidat (§8.3) |
| Dukungan ponsel SF: satu catatan [belum diverifikasi], satu catatan [sekunder] (FAQ via ringkasan pencarian) | Dicatat sebagai [sekunder]; kesimpulan "vendor konsol tidak membawa tab ke ponsel" bertumpu pada D365 [resmi] |
| Render tab lama: "key activeTabID" vs kondisional | Dikoreksi di §1.1 |

---

## 3. Aksesibilitas

### 3.1 Pola ARIA yang benar

- `role=tab` wajib berpasangan dengan `tabpanel` lewat `aria-controls`; anak `tab` bersifat
  presentational [resmi, APG Tabs; MDN tab role]. `tablist` adalah container yang fokusnya wajib
  dikelola penulis [resmi, ARIA 1.2 §4.3.1].
- "DO NOT use this or the WAI-ARIA tabs pattern for page navigation" [resmi, Chrome developer
  guidance]; "do not use the tabs component as a form of page navigation" [resmi, GOV.UK Design
  System]. Marco Zehe dan WebAIM sepakat [sekunder].
- `aria-current="page"` menandai halaman saat ini dalam sekumpulan link; jangan pakai sebagai pengganti
  `aria-selected` di `tab` [resmi, MDN]. APG Disclosure Navigation memakainya pada link aktif [resmi].
- **Kesimpulan [inferensi]:** setiap workspace tab Palemo adalah route dengan URL, kontennya `<main>`
  halaman, bukan panel yang terikat ke tab. Polanya:

```tsx
<nav aria-label={t`Halaman terbuka`}>
  <ul>
    <li>
      <Link to={tab.to} params={tab.params} search={tab.search}
            aria-current={active ? "page" : undefined}>
        <Icon aria-hidden /><span>{title}</span>
      </Link>
      <button type="button" aria-label={t`Tutup ${title}`}><XIcon aria-hidden /></button>
    </li>
  </ul>
</nav>
<div role="status" className="sr-only">{announcement}</div>
```

### 3.2 Keyboard dan fokus

- Pola nav: link dijangkau Tab/Shift+Tab; panah/Home/End hanya tambahan [resmi, APG Disclosure
  Navigation]. Delete untuk menutup tab adalah opsi di APG Tabs dan fokus pindah ke tab berikutnya
  [resmi].
- Rekomendasi [inferensi]: Tab biasa (dua stop per tab: link + tutup); panah kiri/kanan berpindah antar
  link di strip; Delete pada link yang fokus menutup tab; tombol tutup yang terlihat tetap jalur utama.
- Setelah menutup: fokus ke link tab berikutnya, atau sebelumnya bila tidak ada. Bila yang ditutup
  tab aktif, router pindah ke tab penerus. Jangan biarkan fokus jatuh ke `<body>` [inferensi dari APG].
- Interaksi dengan `useFocusHeadingOnNavigate` (`apps/web/src/app/shell/app-shell.tsx:65-77`): aktivasi
  tab lewat klik memindah fokus ke `<h1>` — benar untuk klik. Untuk tutup via keyboard, fokus harus
  tetap di strip; perlu pengecualian (mis. navigasi dengan `state` penanda) [inferensi].
- Pintasan karakter tunggal tunduk pada SC 2.1.4 [belum diverifikasi hari ini].

### 3.3 Nama tombol tutup, target, dan pengumuman

- `<button>` tidak boleh punya turunan interaktif [resmi, HTML spec]; axe `nested-interactive`
  [resmi, Deque]. Tombol tutup = `<button type="button">` saudara link, nama `Tutup {judul}` /
  `Close {title}` lewat Lingui, ikon `aria-hidden`.
- Target ≥ 24×24 CSS px atau memenuhi pengecualian spacing [resmi, SC 2.5.8]. Tombol X mungil
  menempel di link rawan gagal; pakai area klik 24 px (strip hanya di desktop).
- Pesan status ("{judul} ditutup", "Batas 8 tab") lewat region `role="status"` polite yang selalu ada
  [resmi, SC 4.1.3 + ARIA22]. Apakah Sonner mengekspos live region: [belum diverifikasi].
- SC 2.4.11: strip menambah tinggi area sticky; `scroll-padding-top` harus mencakup header + strip
  [resmi untuk teknik C43; penerapan = inferensi]. `apps/web/src/styles/base.css:7-21` sudah mengunci
  `--shell-header-h`; strip butuh variabel tinggi sendiri yang dicadangkan sejak awal (CLS, [UX: Layout shift](../../../docs/design/foundations.md#layout-shift)).
- Tab yang fokus dalam strip yang overflow harus digeser terlihat (`scrollIntoView({block:"nearest",
  inline:"nearest"})`) [inferensi].

### 3.4 Drag sebagai satu-satunya cara reorder

SC 2.5.7: fungsi drag harus bisa dicapai dengan satu pointer tanpa drag, dan ekuivalen keyboard saja
**tidak** memenuhi kriteria ini [resmi, Understanding 2.5.7]. `specs/05` juga meminta DnD punya target
terlihat, fallback keyboard, rollback, dan state tersimpan [repo, `specs/05…:90`]. Rekomendasi:
reorder lewat menu tab "Pindah ke kiri" / "Pindah ke kanan" / "Pin"; drag ditunda [inferensi].

### 3.5 Penilaian ARIA aplikasi lama (`apps/web/src/App.tsx:846-888`)

| # | Masalah | Dasar |
|---|---|---|
| 1 | `role=tab` tanpa `aria-controls`/`tabpanel`; padahal navigasi halaman | APG Tabs; Chrome; GOV.UK [resmi] |
| 2 | Tanpa roving tabindex/panah, padahal `tablist` dideklarasikan | APG Tabs; ARIA 1.2 [resmi] |
| 3 | Tombol tutup `<i role="button">` bersarang di `<button role=tab>`; anak `tab` presentational sehingga tombol praktis hilang dari pohon aksesibilitas | MDN tab role; HTML spec [resmi] |
| 4 | `<i role="button">` tanpa `tabindex`/handler keyboard → tutup hanya dengan mouse | [inferensi dari kode] |
| 5 | Reorder hanya HTML5 drag | SC 2.5.7 [resmi] |
| 6 | Target "x" kemungkinan < 24 px | SC 2.5.8 [inferensi; CSS tidak diukur] |
| 7 | Tanpa pengumuman tutup/batas; tab tertua dibuang diam-diam | SC 4.1.3 [inferensi dari kode] |
| 8 | Label hardcoded bahasa Inggris | [inferensi] |
| 9 | Apakah axe menandai #3 (turunan tidak focusable) | [belum diverifikasi] |

---

## 4. Status halaman

### 4.1 `<Activity>` vs URL + cache Query + scroll restoration

- `<Activity>` diumumkan di React 19.2 (blog 2025-10-01) [resmi, dicek ulang]. Mode hidden:
  `display: "none"`, efek dihancurkan ("destroy their Effects"), state dipulihkan saat tampil lagi;
  anak tetap re-render "at a lower priority"; efek samping DOM seperti `<video>`, `<audio>`,
  `<iframe>` tetap berjalan sehingga perlu cleanup di `useLayoutEffect`; pre-render hanya mengambil
  data dari sumber yang memicu Suspense, "Activity does not detect data fetched inside an Effect"
  [resmi, react.dev/reference/react/Activity, dicek ulang 2026-12-12]. Halaman referensi menyarankan
  menganggap Activity tersembunyi "as being unmounted" [resmi]. React 19.3 memperbaiki portal di Activity hidden (#35091) dan
  `useSyncExternalStore` (#36947) [resmi, blog 19.3].
- TanStack Query: `gcTime` default 5 menit, `staleTime` default 0 [resmi]. v2 menyetel `staleTime`
  global 30 dtk (`apps/web/src/app/query-client.ts:67`).
- TanStack Router: `scrollRestoration: true` sudah aktif (`apps/web/src/app/router.ts:17`); "`__TSR_key`
  is the unique key generated for each entry in the history", bisa diganti lewat
  `getScrollRestorationKey` (contoh docs: `(location) => location.pathname`) [resmi, docs scroll
  restoration, dicek ulang 2026-12-12; bagian teks docs menyebut opsi itu `getKey`, contohnya
  `getScrollRestorationKey` — pakai nama dari tipe di versi 1.171.0].

| | Activity per tab | URL + Query cache + scroll |
|---|---|---|
| State efemeral (input, expand) | Dipertahankan | Hilang kecuali di URL/draft |
| Memori | DOM + fiber × N tab | Hanya cache data |
| Data | Tab tersembunyi bisa basi sampai tampil | Satu cache |
| Risiko | Media/iframe, `id` DOM ganda, fokus, observer per tab | Kehilangan state efemeral |

Rekomendasi [inferensi]: v1 memakai URL + cache + scroll. Filter, sort, cursor, dan tab internal
halaman sudah di search params Zod (W3, [UX: State tabel di URL](../../../docs/design/data-tables.md#state-tabel-di-url)), jadi yang hilang hanya state efemeral kecil.
`<Activity>` boleh dievaluasi kemudian untuk ≤3 tab MRU di desktop, setelah diukur.
Scroll: aktivasi tab = navigasi `push` baru, sehingga key per entri history tidak memulihkan posisi
lama. Simpan `scrollY` terakhir per tab di registry dan pulihkan setelah render, atau set
`getScrollRestorationKey` ke `tabId + href` [inferensi; perlu dicoba].

### 4.2 Form belum disimpan saat tab ditutup

- v2 sudah punya blocker router + `beforeunload` untuk form yang berubah ([UX: Perubahan belum tersimpan](../../../docs/design/forms.md#perubahan-belum-tersimpan);
  `apps/web/src/shared/overlays/discard-guard.tsx`, `features/org/components/division-edit-page.tsx`).
- Mengaktifkan tab lain = navigasi router → blocker terpicu dengan sendirinya [inferensi: docs
  navigation-blocking menyebut blocker dipasang pada "the entire underlying history API", tetapi tidak
  menyebut `navigate()` programatik secara eksplisit; cek saat implementasi]. `useBlocker` punya
  `shouldBlockFn`, `withResolver` (dialog kustom), `enableBeforeUnload` [resmi, dicek ulang].
- **Menutup** tab non-aktif bukan navigasi → blocker tidak terpicu. Halaman yang kotor harus
  mendaftarkan flag `dirty` ke registry tab (hook kecil di form), dan tombol tutup memakai dialog
  "Buang perubahan?" yang sama [inferensi].
- Karena hanya tab aktif yang ter-mount, tab non-aktif tidak pernah kotor di v1: berpindah dari tab
  kotor sudah ditahan blocker. Jadi aturan "jangan tutup otomatis tab kotor" cukup diterapkan pada tab
  aktif [inferensi].
- Isi form **tidak** disimpan di Web Storage (OWASP: "avoid storing any sensitive information in local
  storage" [resmi]). Draft persisten = entitas server (knowledge sudah punya draft) [inferensi].

---

## 5. Router & URL

| Kasus | Perilaku yang diusulkan [inferensi kecuali disebut] |
|---|---|
| Deep link | Setiap tab = URL penuh. Membuka link Palemo dari luar → URL dimuat di tab aktif (atau tab baru bila daftar kosong); daftar tab lain dipulihkan dari storage |
| Refresh | Route aktif dari URL; daftar dari `sessionStorage` (bertahan saat reload di tab browser yang sama [resmi, OWASP/MDN tentang lifetime sessionStorage]) |
| Back/Forward | Satu history stack global milik browser. Navigasi di dalam tab = `push`; aktivasi tab = `push` ke URL terakhir tab itu. Back yang membawa ke URL yang tidak cocok dengan tab mana pun → URL itu dimuat di tab aktif (tidak membuka ulang tab yang sudah ditutup, beda dari `apps/web/src/App.tsx:308-317`) |
| Ctrl/Cmd+klik, klik tengah | **Tidak disentuh**: `<Link>` merender `<a href>` yang "can be… cmd/ctrl + clicked to open in a new tab" [resmi, TanStack Router navigation]. Tab browser baru memulai daftar sendiri (`sessionStorage` per tab browser) |
| Beberapa tab browser | Daftar per tab browser, tab aktif per jendela. Tidak ada sinkronisasi silang di v1 → tidak ada saling timpa. `BroadcastChannel` [resmi, MDN] tidak diperlukan |
| Filter/seleksi | `replace` (pedoman Fiori [resmi]); pindah halaman/entitas = `push` |
| Route masking | Jangan dipakai untuk tab; URL harus jujur agar bisa dibagikan [inferensi] |

URL terakhir per tab disimpan agar mengklik tab kembali ke sub-route terakhir (mis. `/projects/X?tab=tasks`).

---

## 6. Ponsel

- HIG: tab bar untuk seksi tetap, "easier to navigate among fewer tabs"; tab view "Not supported in
  iOS"; sheet — "Avoid using a sheet to help people navigate your app's content" [resmi, HIG via
  endpoint JSON]. Safari iPhone memakai tombol Tabs → overview [resmi, Apple Support].
- Material: primary tabs untuk tujuan tetap di bawah top app bar; navigation bar 3–5 tujuan [resmi,
  developer.android.com]. Microsoft (Win7, tidak diperbarui): "Don't scroll horizontal tabs" [resmi].
- Target sentuh 44 pt (Apple) / 48 dp (Android) [resmi] → di lebar 360–390 px hanya muat 2–3 tab
  berlabel dan baris tetap ±6–7 % tinggi viewport [inferensi].
- D365 tidak mendukung workspace di ponsel [resmi]; SF console tidak di app mobile [sekunder]; SAP BTP
  melarang "Open in New Tab" di mobile [resmi].
- v2 di bawah `md` sudah punya bottom nav + timer bar ("hindari tab overflow",
  `apps/web/UX-GUIDELINES.md:374-405`).

| Opsi | Penilaian [inferensi] |
|---|---|
| Strip horizontal | Tidak dianjurkan |
| Disembunyikan (daftar tetap ada di storage) | **Default v1** |
| Baris "Halaman terbuka" di sheet Lainnya → daftar baris ≥48 px dengan tutup | Opsi v2; sheet hanya daftar pilih-lalu-tutup, ditutup dengan Back |
| Tombol jumlah tab di header ala Safari | Menambah ikon di header sempit; tidak diusulkan |

Ambang lebar: `lg` (sidebar penuh), bukan `md` — di `md` rail ikon + konten masih sempit [inferensi;
perlu dicek di URL preview dengan label `id` yang lebih panjang].

---

## 7. Kapan fitur ini buruk + mitigasi

| Risiko | Bukti | Mitigasi |
|---|---|---|
| Disorientasi, Back rusak | NN/g: tab/jendela baru membingungkan dan "prevent the use of the Back button", lebih parah di mobile [resmi, NN/g 2020] | Tab = URL; Back tetap browser; tanpa tab di ponsel |
| Tab dipaksakan | NN/g page parking: "Don't force new tabs" [resmi] | Navigasi biasa tidak membuat tab; hanya "Buka di tab" |
| Tab hoarding | CHI'21 "When the Tab Comes Due" (dikutip di Tabs.do UIST'21) — tab sebagai memori kerja menghasilkan clutter [resmi, paper]; 25 % peserta mengalami crash [resmi, siaran CMU] | Batas 8; tutup LRU bersih dengan pengumuman |
| Label tak terbaca | NN/g: label menyusut "only a few characters" [resmi] | Lebar min tab, judul dipotong elipsis + tooltip judul penuh, ikon jenis entitas, overflow ke menu |
| Tiga lapis tab (browser → workspace → tab halaman) | MS: "Don't nest tabs" [resmi]; SAP: jangan tab di dalam tab [resmi] | Tab internal halaman memakai gaya segmented/garis bawah, strip memakai gaya chip |
| Memori/kinerja | [inferensi] keep-alive mengalikan DOM dan observer | Hanya tab aktif ter-mount; tanpa polling latar |
| Duplikasi model mental browser | Tabs.do: pemakaian Back turun 40 % → 7 % seiring tabbed browsing [resmi, paper] — pengguna sudah punya tab browser | Fitur bisa dimatikan per user (decision WT-1); ukur pemakaian |
| Alur linear satu tugas (staff) | [inferensi] | Strip disembunyikan bila hanya 1 tab |

Ukur lewat `POST /api/v1/events` (sudah ada; body ≤ 4 KiB; `EventName` enum allowlist,
`apps/api/openapi.yaml:4766-4778`, nama asing → 422). Butuh nilai enum **aditif** baru, mis.
`workspace_tab_opened` / `workspace_tab_closed` dengan properti angka saja (jumlah tab, sumber "Buka
di tab"), tanpa judul atau ID entitas [inferensi]. Yang diukur: jumlah tab rata-rata, rasio tab yang
dibuka tapi tak pernah dikunjungi lagi, frekuensi "Buka di tab" per role [inferensi]. (K-UX14 hanya
tentang Web Vitals, bukan prasyarat.)

---

## 8. Rekomendasi desain konkret untuk v2

### 8.1 Model data

```ts
// src/app/workspace-tabs/types.ts — hanya identitas route; tanpa judul, tanpa data entitas.
type TabRouteId = (typeof TAB_ROUTE_ALLOWLIST)[number]; // mis. "/_app/projects/$projectId"
type WorkspaceTab = {
  id: string;                      // crypto.randomUUID(), lokal
  routeId: TabRouteId;
  params: Record<string, string>;  // UUID saja, divalidasi Zod
  search?: Record<string, unknown>;// hanya key yang di-allowlist per route (tanpa `q` teks bebas)
  pinned: boolean;
  lastActiveAt: number;            // untuk LRU; epoch ms
};
type WorkspaceTabsState = { v: 1; tabs: WorkspaceTab[]; activeId: string | null };
// Runtime saja (tidak disimpan): dirty: Set<string>, scrollY: Map<string, number>.
```

Judul **diturunkan di klien**, tidak disimpan [inferensi]:
- Route list: `staticData.title` (`apps/web/src/app/shell/use-page-title.ts:6-10`).
- Route detail: baca cache Query dengan `queryOptions` milik route (`getQueryData`, tanpa fetch); bila
  belum ada di cache → judul route + nama jenis ("Project"), lalu terisi saat halaman dibuka.

Alasan tidak menyimpan judul: judul entitas adalah konten buatan user; bila disimpan ia bisa basi,
tetap terlihat setelah akses dicabut, tidak terhapus saat entitas dihapus, dan menjadi data bisnis di
browser storage (pelajaran dari `apps/web/src/App.tsx:497-516`) [inferensi]. Search teks bebas dikecualikan
karena bisa memuat nama orang/isi [inferensi].

### 8.2 Aturan buka / ganti / dedup

| Pemicu | Hasil |
|---|---|
| Klik item sidebar/bottom nav, link biasa, Back/Forward | Ganti URL tab aktif (in-place), seperti browser |
| Klik tab di strip | Aktifkan tab → `navigate` (`push`) ke URL terakhirnya |
| Aksi "Buka di tab" (menu baris/kartu, menu ⋯ di header detail) | Kunci `routeId + params`: sudah ada → aktifkan; belum → tab baru **di kanan tab aktif** (VS Code `openPositioning: right`, Firefox `relatedAfterCurrent` [resmi]) lalu aktifkan |
| Ctrl/Cmd+klik, klik tengah, "Buka di tab baru" browser | Tidak dicegat; browser membuka tab browser |
| Route edit (`…/edit`) yang entitasnya sudah terbuka dalam mode edit di tab lain | Aktifkan tab itu (cegah edit ganda; If-Match di API tetap penjaga utama) |
| Daftar kosong (tab browser baru / pertama kali) | Satu tab dari URL saat ini |
| Tutup tab terakhir | Tidak diizinkan: tombol tutup disembunyikan bila hanya satu tab (seperti lama) dan strip disembunyikan |

Tidak ada tab preview di v1: karena navigasi biasa sudah in-place, tab aktif berperan seperti tab
preview [inferensi].

### 8.3 Batas & saat penuh

- Batas **8** (konstanta klien, sama dengan default lama; di bawah 10 VS Code/JetBrains/D365) [inferensi].
  Setting per tenant **tidak** di v1 (YAGNI; lihat WT-4).
- Saat "Buka di tab" melewati batas: tutup tab dengan `lastActiveAt` tertua yang **tidak di-pin, tidak
  aktif** (tab non-aktif selalu bersih di v1, §4.2). Umumkan lewat toast + `role=status`:
  **"{judul} ditutup"** dengan aksi **"Urungkan"** (membuka lagi di posisi semula). Toast berisi aksi
  memakai `timeout` ≥ 10 s ([UX: Pola interaksi](../../../docs/design/interaction-and-motion.md#pola-interaksi), WCAG 2.2.1); URL tab yang ditutup tetap ada di history, jadi Back
  memuatnya di tab aktif (§5; tidak membuka ulang tabnya) [inferensi].
- Bila semua tab lain di-pin: tolak, toast **"Batas 8 tab"**.
- Pin maksimal = batas − 1, sehingga selalu ada slot [inferensi].

Copy (Lingui, `en` default + `id`, label saja — `UX-GUIDELINES.md` / memori "app, not chat"):

| Kunci | en | id |
|---|---|---|
| Label strip (`aria-label`) | Open pages | Halaman terbuka |
| Aksi buka | Open in tab | Buka di tab |
| Tutup (`aria-label`) | Close {title} | Tutup {title} |
| Status tutup otomatis | {title} closed | {title} ditutup |
| Aksi toast | Undo | Urungkan |
| Penuh | 8-tab limit | Batas 8 tab |
| Restore gagal | Unavailable | Tidak tersedia |
| Menu tab | Pin · Unpin · Move left · Move right · Close · Close others · Copy link | Pin · Lepas pin · Pindah ke kiri · Pindah ke kanan · Tutup · Tutup lainnya · Salin link |

Penjelasan aturan (mis. mengapa tab ditutup) masuk tooltip, bukan kalimat di UI. Label `id` lebih
panjang: tab tidak berlebar tetap, ruang label +50% ([UX: Panjang teks dua bahasa](../../../docs/design/foundations.md#panjang-teks-dua-bahasa)) [inferensi].

### 8.4 Menu tab (lazy)

Tombol ⋯ per tab (atau klik kanan) berisi label singkat: **Pin** / **Lepas pin**, **Pindah ke kiri**,
**Pindah ke kanan**, **Tutup**, **Tutup lainnya** (melewati pin, seperti SF Shift+w / VS Code),
**Salin link**. Overflow strip: tombol **"+{n}"** membuka daftar semua tab (pola Zendesk/Fiori).
Tidak ada "Close all" yang menutup tab aktif.

### 8.5 Persistensi

**v1 (rekomendasi): `sessionStorage` per tab browser.**
- Key: `palemo:tabs:v1:{tenantId}:{userId}`; isi `WorkspaceTabsState` (§8.1), < 2 KB. `tenantId` dan
  `userId` diambil dari respons `/me` (sesi server), hanya untuk memisahkan namespace storage; tidak
  pernah dikirim ke API sebagai identitas dan tidak dipakai untuk otorisasi.
- Ditulis dengan debounce ±300 ms; dibaca sekali saat shell mount; divalidasi Zod, entri yang
  `routeId`-nya tidak ada di allowlist dibuang.
- Dibersihkan saat logout dan saat tenant/user di `/me` berbeda dari key.
- Saat restore, setiap tab tetap diambil lewat API yang mengecek otorisasi; 403/404 → tab ditutup
  dengan status "Tidak tersedia" [inferensi].
- Isi bukan secret (ID route + UUID), sesuai `specs/05…:55` dan pola allowlist
  `apps/web/src/app/preferences-storage.ts:1-2` [inferensi].
- Konsekuensi: daftar tidak ikut pindah perangkat/browser, dan hilang saat tab browser ditutup (Safari
  dan Chrome bisa memulihkan sessionStorage saat "buka lagi tab tertutup" [belum diverifikasi]).

**Opsi lanjutan (bila perlu lintas perangkat): endpoint aditif.** Desain mengikuti konvensi
`apps/api/openapi.yaml:12-24`:

```
GET  /api/v1/me/workspace-tabs   → 200 WorkspaceTabs + ETag: "<version>"
PUT  /api/v1/me/workspace-tabs   If-Match wajib (428 bila tidak ada, 412 bila basi)
```

```json
// WorkspaceTabs (response)              // WorkspaceTabsUpdate (request, additionalProperties:false)
{ "tabs": [ { "id": "0193…",             { "tabs": [ { "id": "0193…",
    "route_id": "/_app/projects/$projectId",  "route_id": "…", "params": { "projectId": "0193…" },
    "params": { "projectId": "0193…" },        "search": { "tab": "tasks" }, "pinned": false } ],
    "search": { "tab": "tasks" },             "active_tab_id": "0193…" }
    "pinned": false } ],
  "active_tab_id": "0193…", "limit": 8, "version": 3 }
```

- Validasi server: `tabs` ≤ batas (422, bukan potong diam-diam); `id` UUID; `route_id` dari allowlist
  server; `params` hanya UUID sesuai nama param route; `search` per route allowlist dengan nilai enum/
  angka/cursor; body ≤ 64 KiB; field asing 422.
- Scope (tenant, user) dari sesi, tidak dari body atau path (path `/me/...`, tanpa `{userId}`); tabel
  baru ber-`tenant_id` dengan RLS seperti tabel lain (`apps/api/PLAN.md` fase 1). GET tidak memvalidasi
  akses ke setiap entitas (klien mengambil entitas lewat endpoint biasa, yang mengembalikan 404 lintas
  tenant / 403).
- Resource singleton per user: GET selalu 200; bila belum ada baris → `{tabs: [], version: 0}` dengan
  `ETag: "0"`, sehingga PUT pertama tetap memakai `If-Match: "0"` dan aturan 428/412
  (`openapi.yaml:17`) berlaku tanpa pengecualian [inferensi].
- Aditif: path dan skema baru saja; tidak mengubah `Me`/`updateMe` yang ada.
- Concurrency: **ETag/If-Match** (beda dari `PATCH /me` yang tidak berversi, `openapi.yaml:245`),
  karena dua jendela menulis resource yang sama; 412 → klien GET ulang lalu menerapkan perubahan
  lokal per `id` [inferensi].
- Idempotency-Key: tidak perlu; PUT idempoten (RFC 9110) dan konvensi v2 hanya mewajibkannya untuk
  create/aksi retryable.
- Audit: **tidak** — state UI, bukan mutasi bisnis; mengaudit setiap perubahan tab akan berisik.
  Bertentangan dengan preseden `PATCH /me` yang diaudit (`apps/api/internal/api/handlers/me.go:95-100`);
  perlu keputusan WT-6.
- `Cache-Control: no-store`, `X-Request-Id`, error RFC 9457 seperti endpoint lain.

### 8.6 Pola ARIA & keyboard

- Pola §3.1. Strip `<nav aria-label="Halaman terbuka">`, item aktif `aria-current="page"` + latar pill
  + teks tebal (bukan warna saja, seperti bottom nav di [UX: Shell dan navigasi utama](../../../docs/design/navigation.md#shell-dan-navigasi-utama)).
- Keyboard: Tab/Shift+Tab; ←/→ antar link di strip; Home/End; Delete = tutup; Shift+F10/tombol ⋯ =
  menu tab.
- **Tanpa pintasan global di v1.** Yang dilarang: Ctrl/Cmd+W, T, Shift+T, Tab, 1–9, PgUp/PgDn (milik
  browser [resmi, Chrome shortcuts]). Bila kelak perlu: satu pintasan pembuka daftar "Halaman terbuka"
  dengan modifier, bisa dimatikan; kandidat dicek bentrok di Chrome/Safari/Firefox dulu [inferensi].

### 8.7 Perilaku ponsel

Ini tidak bertentangan dengan W11 (mobile-first): layar dirancang dari ponsel, lalu strip ditambahkan
sebagai *progressive enhancement* di `lg`; tidak ada journey yang bergantung pada strip [inferensi].
Strip dirender hanya `lg` ke atas (CSS + `useMediaQuery` dari `src/shared/overlays/use-media-query.ts`
agar tidak me-mount di ponsel). Variabel tinggi strip hanya diset di `lg` (di bawahnya 0) agar
`--shell-header-h`/`scroll-padding-top` di `base.css` tidak berubah untuk ponsel/tablet. Daftar tetap
disimpan; saat layar diperlebar strip muncul. "Buka di tab" disembunyikan di bawah `lg` (SAP BTP
[resmi]). Opsi v2: baris "Halaman terbuka" di sheet Lainnya.

### 8.8 Pelestarian state

URL (search params Zod) → cache Query (`gcTime` default 5 menit cukup untuk 8 tab; naikkan per query
hanya bila terukur) → `scrollY` per tab di registry runtime → blocker + flag `dirty` untuk form. Tanpa
`<Activity>`.

### 8.9 Dampak bundle

- Baseline initial JS **159,59 kB gzip** (`EXECUTION.md:232-233`). Ambang review **+30 kB gzip**
  (`specs/05…:96`). Target fitur ini: **≤ 4 kB gzip** di entry [inferensi; perkiraan: store kecil
  dengan `useSyncExternalStore` + strip + hook storage + Zod schema kecil ±2–4 kB; Zod, Router, Lingui,
  lucide sudah ada di entry].
- Lazy: menu tab, daftar overflow, dialog "Buang perubahan?" (pola `apps/web/src/app/shell/lazy-menus.tsx`).
- **Tanpa library DnD** (`@dnd-kit` dkk. akan masuk entry karena strip ada di shell); reorder lewat
  menu. Tanpa Zustand (W8: store eksternal kecil cukup).
- Ukur dengan output `vite build` sebelum/sesudah (belum ada `size-limit` di repo).

### 8.10 Entri yang DIUSULKAN untuk `PLAN.md` §4 (tidak diedit)

> **Usulan (belum keputusan) — tambah baris di tabel §4:**
>
> | Semua (desktop ≥ lg) | **Halaman terbuka** (workspace tabs): strip di bawah top bar, tab = URL, "Buka di tab" eksplisit, batas 8 dengan tutup LRU + Urungkan, pin, menu tab (pindah kiri/kanan, tutup lainnya, salin link), `sessionStorage` per tab browser tanpa judul; tidak tampil di ponsel | — (web saja; endpoint `/me/workspace-tabs` opsional, lihat `research/workspace-tabs.md` §8.5) |
>
> **Usulan keputusan W15:** workspace tabs sebagai `<nav>` link (bukan `tablist`), tanpa library DnD,
> tanpa `<Activity>`, ≤ 4 kB gzip di entry.

---

## 9. Keputusan yang perlu diambil

| ID | Keputusan | Opsi | Rekomendasi | Alasan |
|---|---|---|---|---|
| WT-1 | Bangun fitur ini di v2? | Ya / tunda sampai ada data / tidak (tab browser saja seperti Odoo/Frappe/SAP) | Ya, ringan dan desktop saja; bisa dimatikan per user | Ada permintaan (aplikasi lama punya); risiko ditekan dengan tab = URL |
| WT-2 | Kapan tab baru dibuat | Setiap navigasi (lama, SF) / aksi eksplisit / tab preview (VS Code) | Aksi eksplisit "Buka di tab"; navigasi biasa in-place | NN/g "don't force new tabs"; mencegah hoarding |
| WT-3 | Ctrl/Cmd+klik | Bajak untuk tab dalam aplikasi (SF, D365) / biarkan browser | Biarkan browser | Odoo/Frappe/SAP [resmi]; URL tetap berguna |
| WT-4 | Batas | Konstanta 8 / setting tenant 1..12 (lama) / tanpa batas | Konstanta 8 | Tanpa UI settings dan migrasi tambahan; bisa jadi field `Tenant` aditif nanti |
| WT-5 | Saat penuh | Tolak (D365) / tutup LRU bersih tak-pin + Urungkan | LRU + Urungkan; tolak bila semua di-pin | Lebih ramah, tidak ada state hilang (tab = URL) |
| WT-6 | Persistensi | `sessionStorage` per tab browser / `localStorage` per user / API `/me/workspace-tabs` | `sessionStorage` dulu | Tanpa saling timpa antar jendela, tanpa endpoint baru; API hanya bila diminta lintas perangkat (dengan ETag, tanpa audit — perlu keputusan audit) |
| WT-7 | Judul tab | Disimpan / diturunkan dari cache+route | Diturunkan | Tanpa data entitas di storage/server; tidak basi |
| WT-8 | Pelestarian state | `<Activity>` / URL + cache + scroll | URL + cache + scroll | Memori kecil, satu sumber kebenaran (W8) |
| WT-9 | Ponsel | Sembunyikan / sheet "Halaman terbuka" / strip | Sembunyikan di v1 | HIG/Material/D365/SAP; bottom nav + timer sudah memakai ruang |
| WT-10 | Reorder | Drag (dnd library) / drag native + menu / menu saja | Menu saja di v1 | SC 2.5.7; bundle; `specs/05…:90` |
| WT-11 | Pintasan global | Tidak ada / satu pembuka daftar / Ctrl+Shift+1–9 (ZD) | Tidak ada di v1 | Bentrok browser/OS; SC 2.1.4 |
| WT-12 | Ambang lebar strip | `md` / `lg` | `lg` | Ruang dengan rail ikon dan label `id`; cek di URL preview |
| WT-13 | Di mana saklar "matikan fitur" per user disimpan (WT-1) | `localStorage` allowlist seperti `preferences-storage.ts` (per browser) / field aditif di `Me` + `updateMe` (lintas perangkat, ikut diaudit seperti locale/theme) / tanpa saklar | `localStorage` allowlist di v1 | Bukan data sensitif (boolean); tanpa perubahan API. Pindah ke `/me` bila WT-6 memilih API |
| WT-14 | Isi `PLAN.md` §4 dan keputusan W15 | Terima usulan §8.10 / tunda | Tunda sampai WT-1 diputuskan | `PLAN.md` berstatus disetujui; perubahan butuh keputusan pemilik produk |

---

## 10. Celah yang belum terverifikasi

- Halaman Salesforce Help resmi (403): overflow, perilaku ponsel, restore default Lightning.
- Zendesk: batas, dedup, pin, persistensi, ponsel; pintasan Ctrl+Shift+1–9 (halaman 404).
- D365: perilaku saat sesi ke-10; mekanisme overflow; pin.
- Teks normatif ARIA 1.2 untuk role `tab`; apakah axe menandai `<i role="button">` non-focusable.
- Apakah Sonner mengekspos live region; perilaku `sessionStorage` saat tab browser dibuka lagi.
- Perkiraan ukuran bundle (≤4 kB) belum diukur.
- Kunci scroll restoration per tab di TanStack Router belum dicoba; nama opsi (`getKey` vs
  `getScrollRestorationKey`) dicek di tipe 1.171.0.
- Apakah blocker TanStack menahan `navigate()` programatik (docs hanya menyebut "underlying history
  API").
- Dicek ulang 2026-12-12 tetapi 403: Salesforce workspaceAPI, SAP BTP "open in new browser tab".
- D365 session restore: rincian "latest updated browser tab" (halaman enable-session-restore tidak
  dibaca ulang). VS Code: pinned pada Close All.
- Odoo/Frappe/SAP Fiori untuk dimensi batas/pin/overflow/ponsel bernilai "—" karena tidak punya tab
  dalam aplikasi; bukan celah data.

---

## 11. Sumber (diakses 2026-12-12)

Repo: `apps/web/src/App.tsx`, `backend/app/Http/Controllers/WorkspaceController.php`,
`apps/web/src/app/shell/app-shell.tsx`, `apps/web/src/app/shell/top-bar.tsx`,
`apps/web/src/app/shell/use-page-title.ts`, `apps/web/src/app/router.ts`, `apps/web/src/app/query-client.ts`,
`apps/web/src/styles/base.css`, `apps/web/UX-GUIDELINES.md`, `apps/web/PLAN.md`, `apps/api/PLAN.md`,
`apps/api/openapi.yaml`, `EXECUTION.md`, `specs/05-security-performance-standards.md`.

Produk:
- Salesforce Console Developer Guide (PDF): https://resources.docs.salesforce.com/latest/latest/en-us/sfdc/pdf/api_console.pdf
- Salesforce Console Summer '25 (mirror): https://blog.bessereau.eu/assets/pdfs/console.pdf
- Salesforce release note tab limit: https://help.salesforce.com/s/articleView?language=en_US&id=release-notes.rn_console_tab_limit.htm&type=5&release=242
- Salesforce console performance (2017): https://developer.salesforce.com/blogs/engineering/2017/01/salesforce-console-performance
- Salesforce clear workspace tabs: https://thesalesforcetutorial.blogspot.com/2022/12/clear-workspace-tabs-for-new-console.html
- Salesforce Idea state per user: https://ideas.salesforce.com/s/idea/a0B8W00000GdZdzUAF
- Salesforce mobile limits: https://help.salesforce.com/s/articleView?id=sf.limits_mobile_sf1_nav_and_actions.htm&language=en_US&type=5
- Salesforce workspaceAPI: https://developer.salesforce.com/docs/atlas.en-us.api_console.meta/api_console/sforce_api_console_methods_lightning_workspaceAPI.htm
- D365 overview: https://learn.microsoft.com/en-us/dynamics365/customer-service/implement/csw-overview
- D365 sessions: https://learn.microsoft.com/en-us/dynamics365/customer-service/use/oc-manage-sessions
- D365 app tabs: https://learn.microsoft.com/en-us/dynamics365/customer-service/use/oc-manage-applications
- D365 canCreateTab: https://learn.microsoft.com/en-us/dynamics365/customer-service/develop/reference/methods/cancreatetab
- D365 session restore: https://learn.microsoft.com/en-us/dynamics365/customer-service/administer/enable-session-restore
- D365 2023 wave 1: https://learn.microsoft.com/en-us/dynamics365/release-plan/2023wave1/service/dynamics365-customer-service/multitask-efficiently-enhanced-customer-service-workspace-layout
- Zendesk ticket tabs: https://support.zendesk.com/hc/en-us/articles/4408844108826-Using-ticket-tabs-to-manage-conversations
- Zendesk shortcuts: https://support.zendesk.com/hc/en-us/articles/9285444325914 , https://support.zendesk.com/hc/en-us/articles/4408832849946
- Odoo 17.2 / 18.1 release notes: https://www.odoo.com/odoo-17-2-release-notes , https://odoo.com/odoo-18-1-release-notes
- Odoo `action_service.js` / `router.js`: https://github.com/odoo/odoo/blob/18.0/addons/web/static/src/webclient/actions/action_service.js , https://github.com/odoo/odoo/blob/18.0/addons/web/static/src/core/browser/router.js
- Frappe router / list view / forum: https://github.com/frappe/frappe/blob/develop/frappe/public/js/frappe/router.js , https://github.com/frappe/frappe/blob/develop/frappe/public/js/frappe/list/list_view.js , https://discuss.frappe.io/t/multiple-tab-pages-would-be-much-more-user-friendly/94173
- SAP Fiori navigation: https://www.sap.com/design-system/fiori-design-web/v1-139/foundations/best-practices/global-patterns/navigation/navigation
- SAP multi-instance: https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/usage
- SAP BTP open in new tab: https://www.sap.com/design-system/btp/patterns/opening-objects/open-in-new-browser-tab/usage
- Postman: https://learning.postman.com/docs/getting-started/basics/navigating-postman/ , https://learning.postman.com/docs/getting-started/installation/settings/general-settings , https://learning.postman.com/docs/getting-started/basics/syncing , https://community.postman.com/t/how-to-sync-open-tabs/50962
- VS Code: https://code.visualstudio.com/docs/getstarted/userinterface , https://code.visualstudio.com/docs/configure/custom-layout , https://code.visualstudio.com/updates/v1_42 , https://code.visualstudio.com/updates/v1_46 , https://code.visualstudio.com/updates/v1_67 , https://github.com/microsoft/vscode/blob/main/src/vs/workbench/browser/workbench.contribution.ts
- JetBrains: https://www.jetbrains.com/help/idea/managing-editor-tabs.html , https://www.jetbrains.com/help/idea/settings-editor-tabs.html
- Chrome: https://support.google.com/chrome/answer/157179?hl=en , https://support.google.com/chrome/answer/2391819?hl=en , https://support.google.com/chrome/answer/12929150?hl=en
- Firefox newTabPosition: https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/browserSettings/newTabPosition
- Safari: https://support.apple.com/guide/mac-help/mchlgtd_web01/mac , https://support.apple.com/guide/iphone/open-and-close-tabs-iph489b9313f/ios

Aksesibilitas:
- APG Tabs: https://www.w3.org/WAI/ARIA/apg/patterns/tabs/
- APG Disclosure Navigation: https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/examples/disclosure-navigation/
- MDN tab role: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/tab_role
- MDN aria-current: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-current
- WAI-ARIA 1.2: https://www.w3.org/TR/wai-aria-1.2/
- Chrome tabs guidance: https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/tabs
- GOV.UK tabs: https://design-system.service.gov.uk/components/tabs/
- Marco Zehe: https://marcozehe.de/advanced-aria-tip-1-tabs-in-web-apps/
- WebAIM tabs: https://webaim.org/techniques/tabs/
- Adrian Roselli: https://adrianroselli.com/2019/06/link-disclosure-widget-navigation.html
- HTML button: https://html.spec.whatwg.org/multipage/form-elements.html#the-button-element
- axe nested-interactive: https://dequeuniversity.com/rules/axe/4.10/nested-interactive
- WCAG 2.2 Understanding 4.1.3 / 2.5.7 / 2.5.8 / 2.4.11: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html , https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html , https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html , https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html

State/router:
- React Activity: https://react.dev/reference/react/Activity ; React 19.2: https://react.dev/blog/2025/10/01/react-19-2 ; React 19.3: https://react.dev/blog/2026/09/09/react-19-3
- TanStack Query caching: https://tanstack.com/query/latest/docs/framework/react/guides/caching
- TanStack Router: https://tanstack.com/router/latest/docs/framework/react/guide/scroll-restoration , https://tanstack.com/router/latest/docs/framework/react/guide/search-params , https://tanstack.com/router/latest/docs/framework/react/guide/navigation-blocking , https://tanstack.com/router/latest/docs/framework/react/guide/navigation , https://tanstack.com/router/latest/docs/framework/react/guide/route-masking
- MDN BroadcastChannel: https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel
- OWASP HTML5 Security: https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html

Ponsel dan UX:
- HIG tab bars / tab views / sheets / accessibility: https://developer.apple.com/design/human-interface-guidelines/tab-bars , https://developer.apple.com/design/human-interface-guidelines/tab-views , https://developer.apple.com/design/human-interface-guidelines/sheets , https://developer.apple.com/design/human-interface-guidelines/accessibility
- Android tabs / navigation bar / accessibility: https://developer.android.com/develop/ui/compose/components/tabs , https://developer.android.com/develop/ui/compose/components/navigation-bar , https://developer.android.com/guide/topics/ui/accessibility/apps
- Material 1 tabs: https://m1.material.io/components/tabs.html
- Microsoft Win7 tabs: https://learn.microsoft.com/en-us/windows/win32/uxguide/ctrl-tabs
- NN/g: https://www.nngroup.com/articles/tabs-used-right/ , https://www.nngroup.com/articles/multi-tab-page-parking/ , https://www.nngroup.com/articles/new-browser-windows-and-tabs/ , https://www.nngroup.com/articles/user-control-and-freedom/
- Tabs.do (UIST'21): https://doi.org/10.1145/3472749.3474777 ; When the Tab Comes Due (CHI'21): https://doi.org/10.1145/3411764.3445585 ; CMU: https://www.cmu.edu/news/stories/archives/2021/may/overcoming-tab-overload.html
