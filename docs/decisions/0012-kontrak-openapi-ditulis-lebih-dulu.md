# 0012. Kontrak OpenAPI ditulis lebih dulu

Status: Diterima

## Konteks

Aplikasi web dan connector membutuhkan satu sumber kebenaran untuk bentuk request dan respons.
Kontrak yang dibuat dari anotasi kode mudah tertinggal dari perilaku sebenarnya.

## Keputusan

- Kontrak OpenAPI 3.1 ditulis lebih dulu di `apps/api/openapi.yaml`.
- Kode server dibuat dengan `oapi-codegen` v2.8.1 atau lebih baru (`std-http-server` dan
  `strict-server`). Versi v2.8.1 menutup advisory code injection.
- Request divalidasi terhadap kontrak dengan `kin-openapi/openapi3filter`.
- Bila dukungan OpenAPI 3.1 bermasalah, spec diturunkan ke 3.0.3.

Alternatif yang tidak dipakai: swaggo dari anotasi, huma, dan ogen.

## Konsekuensi

- Klien web dibuat dari kontrak yang sama (lihat [0032](0032-kode-orval-di-commit.md)).
- Dukungan OpenAPI 3.1 di oapi-codegen masih berstatus awal, jadi kontrak dijaga dengan lint dan
  `oasdiff`. Penjaganya ada di [Panduan kontribusi](../../CONTRIBUTING.md#penjaga-kontrak-api).
