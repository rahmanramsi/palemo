# Spike Wordcraft sebagai editor .docx di knowledge (2026-12-12)

Koordinator, uji nyata di browser (Yab/Safari) dengan rilis web resmi.

- Rilis: `storytold/wordcraft` v0.21.0 (2026-12-09), `wordcraft-web-0.21.0.zip`, SHA-256 cocok dengan
  `SHA256SUMS.txt` (56bb1f19…51b3f). Lisensi MIT/Apache-2.0. Status proyek: alpha.
- Ukuran: wasm 127 MB mentah, **41,8 MB gzip / 24,4 MB brotli**; JS loader 25,8 kB gzip.
  (`HOSTING.md` menyebut ~5 MB terkompresi — sudah tidak sesuai rilis ini.) Header: `application/wasm`,
  cache immutable untuk file berhash, tanpa COOP/COEP.
- Host mode `?host=parent` (iframe same-origin, kontrak `craft-web-host` v1): `wordcraft:ready` →
  host kirim `wordcraft:open {name, bytes}` → dokumen tampil ±2,8 s setelah halaman dibuka (cache
  lokal); mengetik → `wordcraft:dirty {dirty:true}`; Cmd+S → `wordcraft:save {name:"sop.docx",
  saveAs:false, bytes}` (976 B → 7.032 B) lalu `dirty:false`. `?author=` mengisi nama untuk komentar.
- Masalah yang terlihat:
  - **Aksesibilitas web: nol.** DOM iframe hanya 14 node, 0 elemen ber-role, tanpa teks; screen reader
    tidak mendapat apa pun (AccessKit hanya di build desktop).
  - Dialog "Get the Missing Fonts" (Aptos) muncul saat membuka dokumen; host bisa mengirim `fonts`.
  - Input keyboard baru masuk setelah canvas iframe difokuskan.
  - UI ribbon gaya Word sendiri (bukan shadcn/tema Palemo); `window.wordcraft` command API tidak
    terpasang di build rilis ini.
  - Tanpa edit bersama real-time (docs/gaps.md #22).
- Yang tetap harus dibangun di Palemo bila dipakai: penyimpanan file .docx per item (API, batas
  ukuran, cek zip-bomb, versi + If-Match, audit), ekstraksi teks untuk pencarian, pratinjau baca
  tanpa memuat 24–42 MB, CSP `'wasm-unsafe-eval'` khusus path editor.
