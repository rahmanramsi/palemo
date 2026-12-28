# 0019. API hanya punya tes keamanan inti

Status: Diterima

## Konteks

Proyek bergerak dengan pendekatan lean startup. Tes fitur, tes kontrak, dan tes journey di level API
mahal dirawat selama fitur masih sering berubah. Kegagalan isolasi tenant dan otorisasi tetap tidak
boleh lolos.

## Keputusan

- API hanya punya tes keamanan inti. Tidak ada tes fitur, tes kontrak, atau tes journey di API.
- Fitur dicek dengan memakai aplikasinya dan dipantau di produksi.
- Tes keamanan inti dijalankan dengan PostgreSQL nyata sebagai role aplikasi, agar RLS ikut teruji.
  Tes ini wajib mencakup:
  - **Isolasi tenant**: membaca, mengubah, atau menghapus resource tenant lain → `404`; query tanpa
    filter `tenant_id` tetap ditolak RLS.
  - **Otorisasi**: role atau kepemilikan yang tidak berhak → `403`, termasuk self-review, reviewer
    yang tidak berhak, dan objective atau KPI yang diubah staff atau supervisor divisi lain.
  - **Idempotensi** (draft IETF-09): replay mengirim respons tersimpan; payload berbeda → `422`; masih
    diproses → `409`. Scope `(tenant_id, actor_id, key)`.
  - **Sesi**: tanpa sesi → `401`; sesi dicabut → `401`; request lintas origin ditolak.
- Penjaga otomatis tanpa menulis tes: `go vet`, staticcheck atau golangci-lint, `govulncheck`,
  `sqlc vet` (aturan tenant), `sqlc diff`, generate Orval terhadap `openapi.yaml`, dan build.

## Konsekuensi

- Tes ini memenuhi syarat kasus lintas tenant dan role terlarang di `AGENTS.md` dan
  `specs/05-security-performance-standards.md`.
- Journey Playwright di `journeys/` menguji alur user dari luar API.
- Daftar tes dan perintahnya ada di [Panduan kontribusi](../../CONTRIBUTING.md#tes-keamanan-inti-api).
