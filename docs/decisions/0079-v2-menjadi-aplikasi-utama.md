# 0079. Palemo v2 menjadi aplikasi utama di root repo

Status: Diterima (2026-12-28)

## Konteks

Palemo v2 ditulis di folder `v2/` di samping aplikasi Laravel lama ([0006](0006-penulisan-ulang-tanpa-migrasi.md)).
Pemilik meminta v2 menjadi aplikasi utama, bukan folder di dalam repo.

## Keputusan

- Isi `v2/` berada di root repo: `api/`, `web/`, `journeys/`, `docs/`, `deploy/`, dan file produksinya.
- Aplikasi lama dihapus dari branch ini. Kodenya tetap ada di branch `main`, yang tidak diganti.
- `specs/` dan `AGENTS.md` tetap di root.
- Modul Go bernama `github.com/palemo/palemo/api`.
- Nama database, role, container, dan volume `palemo_v2` tidak berubah, supaya data yang ada tetap terbaca.

## Konsekuensi

- **Compose Path** di Dokploy adalah `./compose.production.yaml`.
- Branch yang dibuat sebelum pemindahan masih memakai `v2/` dan perlu disesuaikan saat digabung.
