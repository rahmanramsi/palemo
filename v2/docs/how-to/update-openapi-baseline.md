# Perbarui baseline OpenAPI

Panduan ini menjelaskan cara menerima breaking change yang disengaja pada kontrak `v2/api/openapi.yaml`.

## Baseline dan breaking check

Baseline `api-contract/openapi.baseline.yaml` adalah kontrak terakhir yang diterima.
`make openapi-breaking` menjalankan `oasdiff breaking --fail-on ERR` antara baseline dan `openapi.yaml`.

- Perubahan aditif lolos tanpa mengubah baseline.
- Breaking change hanya boleh selama belum ada klien yang memakai bagian kontrak itu, atau dengan rencana
  migrasi yang terdokumentasi.
- Bila perubahan skema harus ditunda, catat perilaku server sebagai keputusan di `docs/decisions/`.
  Contohnya [`mission_id` wajib saat membuat objective](../decisions/0001-mission-id-wajib-saat-membuat-objective.md).

## Periksa perubahan terhadap kontrak yang sedang dipakai

`make openapi-breaking` hanya membandingkan dengan baseline. Skema yang ditambahkan setelah baseline
dianggap baru, jadi nilai enum respons baru di skema itu lolos tanpa peringatan. Klien web sudah memakai
kontrak terbaru, jadi nilai seperti itu tetap breaking bagi klien.

Untuk menangkapnya, simpan salinan `openapi.yaml` sebelum Anda mengubahnya, lalu bandingkan:

```sh
cp openapi.yaml /tmp/openapi.before.yaml
# ubah openapi.yaml
go tool -modfile=tools.mod oasdiff changelog /tmp/openapi.before.yaml openapi.yaml
```

Perlakukan `response-property-enum-value-added` sebagai breaking change. Tambahkan nilai enum baru di
skema baru, bukan di enum respons yang sudah ada.

## Terima breaking change yang disengaja

Jalankan langkah berikut dari `v2/api`:

1. Ubah `openapi.yaml`.
2. Jalankan `make openapi-breaking` dan periksa setiap breaking change yang dilaporkan.
3. Tulis alasannya di deskripsi perubahan. Bila perubahan itu mengubah keputusan, tulis ADR baru di
   [keputusan arsitektur](../decisions/README.md) dan tandai ADR lama sebagai diganti.
4. Jalankan `make openapi-generate`.
5. Generate ulang klien web dari `v2/web`:

   ```sh
   bun run api:generate
   ```

6. Jalankan `make openapi-baseline` untuk menyalin `openapi.yaml` ke `api-contract/openapi.baseline.yaml`.
7. Commit kedua file bersamaan.

Perbarui baseline juga setelah setiap rilis kontrak yang diterima, agar diff berikutnya membandingkan
dengan kontrak itu.

Aturan lint OpenAPI dan tool yang dipakai ada di [Panduan kontribusi](../../CONTRIBUTING.md) dan
[Kode yang dihasilkan dan toolchain API](../reference/api-codegen-and-toolchain.md).
