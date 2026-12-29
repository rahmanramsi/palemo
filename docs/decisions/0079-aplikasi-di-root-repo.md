# 0079. Aplikasi berada di root repo

Status: Diterima (2026-12-28), diganti sebagian oleh [0080](0080-api-dan-web-di-folder-apps.md)

## Konteks

Repo berisi satu aplikasi. Folder perantara membuat path lebih panjang tanpa memberi informasi.

## Keputusan

- `api/`, `web/`, `journeys/`, `docs/`, `specs/`, dan file production berada di root repo.
- Modul Go bernama `github.com/palemo/palemo/api`.
- Database, role, container, dan volume memakai nama `palemo_v2`.

## Konsekuensi

- **Compose Path** di Dokploy adalah `./compose.production.yaml`.
