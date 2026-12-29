# 0032. Kode hasil Orval di-commit

Status: Diterima

## Konteks

Perubahan kontrak API memengaruhi tipe dan hook di web. Bila kode hasil generate tidak di-commit,
perubahan itu tidak terlihat saat review.

## Keputusan

- Kode hasil Orval di `apps/web/src/api/generated/` di-commit.
- Kode itu tidak pernah diedit tangan dan selalu dibuat ulang dari `apps/api/openapi.yaml`.

## Konsekuensi

- Perubahan kontrak terlihat di diff web.
- Cara membuat ulang klien ada di [Klien API dan build web](../reference/web-client-and-build.md).
