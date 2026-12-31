# 0080. API dan web berada di folder `apps`

Status: Diterima (2026-12-29)

Mengganti letak `api/` dan `web/` di [0079](0079-aplikasi-di-root-repo.md).

## Konteks

Root repo mencampur kode aplikasi dengan dokumen, journey, dan file production.

## Keputusan

- API berada di `apps/api/` dan aplikasi web di `apps/web/`.
- `journeys/`, `docs/`, `specs/`, `Dockerfile`, dan `compose.production.yaml` tetap di root repo.
- Modul Go tetap bernama `github.com/palemo/palemo/api`.

## Konsekuensi

- Perintah API dijalankan dari `apps/api/`, dan perintah web dari `apps/web/`.
- `apps/api` dan `apps/web` bersebelahan, jadi path di antara keduanya tetap `../api` dan `../web`.
- **Compose Path** di Dokploy tetap `./compose.production.yaml`.
