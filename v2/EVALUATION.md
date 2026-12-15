# Evaluasi akhir Palemo v2 — 2026-12-12

Status: gelombang 1–5 selesai dan evaluasi akhir selesai. Setiap gelombang dan setiap evaluasi
diverifikasi ulang oleh koordinator. Log lengkap ada di `v2/EXECUTION.md`. Belum ada commit.

## Hasil

| Sisi | Temuan | Diperbaiki | Tidak diperbaiki | Bukti utama |
|---|---|---|---|---|
| API (`thr_uvqhdr6fge`) | 35 (+3 dibantah) | 27 (semua 5 medium) | 5 low, masing-masing dengan alasan | `make check` 0, `go test -race` 0, migrasi up → down → up (v22), smoke 253/253, SSO fake 121/121, EXPLAIN < 50 ms pada 145 ribu task |
| Web (`thr_dkgy6cqydv`) | 107 (+6 duplikat) | 94 (high 18/18, medium 29/29) | 7 low (sebagian atau dilewati) | typecheck/lint/build 0 tanpa warning, axe 0, CLS maks 0,008, initial JS 159,59 kB gzip |

Rincian per temuan:
- API: `/Users/vantage/.bb/thread-storage/thr_uvqhdr6fge/final/findings.json` dan `checklist.json`
  (checklist specs/05 §5).
- Web: `/Users/vantage/.bb/thread-storage/thr_dkgy6cqydv/findings-table.md` dan `verify/final/`
  (checklist [UX: Checklist review](web/UX-GUIDELINES.md#checklist-review), jurnal per role).

## Sisa risiko
1. **Skala:** pencarian dan filter task serta filter `?risk=` makin lambat seiring jumlah task di
   tenant. Saat ini 31–43 ms pada 145 ribu task. Perlu didesain ulang sebelum ada tenant berisi jutaan task.
2. **Belum diuji di perangkat nyata:** safe area iPhone, keyboard virtual, zoom iOS, tombol Back
   Android, ponsel kelas bawah, dan pembaca layar sungguhan (VoiceOver, TalkBack, NVDA).
3. **Ruang bundle:** tinggal sekitar 0,36 kB di bawah baseline, jadi fitur shell berikutnya harus di-lazy-load.
4. **Ecopa:** status "siap diuji dengan Ecopa", belum go-live. Checklist kebutuhan dari pihak
   Ecopa ada di ECOPA.md §18 dan di laporan `thr_2jmwwiznps`. Yang perlu dikonfirmasi: PKCE S256,
   TTL dan single-use authorization code, serta `occurred_at` baru saat replay.

## Wajib sebelum deploy pertama
- Harness migrasi harus mendukung `CREATE INDEX CONCURRENTLY`, lalu migrasi di-squash.
- Fungsi lookup login dev (`SECURITY DEFINER`, 000006) dipindah keluar dari rantai migrasi.
- Kunci produksi `PALEMO_SECRET_KEYS`, origin HTTPS publik, dan backup tabel config Ecopa.
- Data uji (awalan Smoke/E2E/UX/uxf, tenant PT Bumi/PT Repro) hanya ada di DB dev. Jangan dibawa.
