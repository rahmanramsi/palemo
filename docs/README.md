# Dokumentasi Palemo

Indeks ini mendaftar semua dokumen rinci Palemo, dikelompokkan menurut kebutuhan pembaca. Untuk
menjalankan aplikasi, mulai dari [README](../README.md).

## Panduan langkah

| Dokumen | Isi |
|---|---|
| [Siapkan object storage dokumen Knowledge](how-to/object-storage.md) | SeaweedFS lokal, kunci objek, file Word asli, pembersih objek yatim, dan penghapusan dokumen lama. |
| [Batas dokumen Pengetahuan](how-to/document-editor.md) | Memori server serta batas dokumen, impor, dan ekspor Word. |
| [Hubungkan Palemo ke Ecopa](how-to/connect-ecopa.md) | Registrasi, persetujuan, organisasi pertama, kegagalan, staging ke produksi, dan cadangan rahasia. |
| [Uji SSO Ecopa lokal dengan Keycloak](how-to/local-sso-keycloak.md) | Realm dev, login, back-channel logout, PKCE, dan rotasi rahasia. |
| [Deploy dengan Dokploy](how-to/deploy-dokploy.md) | Docker Compose production: rahasia, domain, pembaruan, kembali ke versi lama, cadangan, dan pemulihan. |
| [Deploy biner tunggal](how-to/deploy-single-binary.md) | Biner produksi tanpa login dev, dengan aplikasi web dari origin yang sama. |
| [Perbarui baseline OpenAPI](how-to/update-openapi-baseline.md) | Menerima breaking change yang disengaja pada kontrak. |
| [Tulis migrasi](how-to/write-migration.md) | Migrasi baru, indeks pada tabel yang sudah ada, dan backfill. |
| [Tulis spec journey](how-to/write-journey-spec.md) | Spec Playwright per journey dan uji regresi komponen. |
| [Jalankan journey secara paralel](how-to/run-journeys-parallel.md) | Mode pool, lock pool, tempo, dan jumlah worker. |
| [Pemecahan masalah](how-to/troubleshooting.md) | Gejala umum di API, database, web, dan journey. |

## Referensi

| Dokumen | Isi |
|---|---|
| [Konfigurasi API](reference/api-config.md) | Variabel lingkungan API dan timeout role `palemo_app`. |
| [Perilaku HTTP API](reference/api-http-behavior.md) | Rantai middleware, probe, timeout, error, cache, paginasi, dan kontrak khusus. |
| [Kode yang dihasilkan dan toolchain API](reference/api-codegen-and-toolchain.md) | sqlc, oapi-codegen, aturan tenant, dan versi tool. |
| [Pagar otomatis](reference/checks.md) | Isi setiap lapis pemeriksaan, perkakas yang dipin, pengecualian, dan CI. |
| [Tes API](reference/api-tests.md) | Database tes, object storage tes, dan cakupan tes keamanan inti. |
| [Uji beban dan anggaran kinerja](reference/load-tests.md) | Perintah, data sintetis, skenario, batas lulus, dan anggaran kueri. |
| [Konvensi database](reference/db-conventions.md) | Migrasi, konvensi skema, grant, RLS, dan data append-only. |
| [Klien API dan build web](reference/web-client-and-build.md) | Klien API, CSP, bundle, cache query, dan toolchain web. |
| [Pola bersama web](reference/web-shared-patterns.md) | Layar daftar, form, overlay, dan state async. |
| [Komponen bersama web](reference/web-shared-components.md) | Katalog `src/shared`, picker, input, dan tampilan. |
| [Halaman detail web](reference/web-detail-pages.md) | Bingkai halaman detail, header, kolom, dan state. |
| [Konfigurasi dan rekaman journey](reference/journeys-config-and-recording.md) | Variabel, proyek Playwright, data uji, tempo, dan overlay rekaman. |
| [Catatan OpenAPI](../apps/api/docs/openapi-notes.md) | Catatan tentang kontrak `apps/api/openapi.yaml`. |

## Penjelasan

| Dokumen | Isi |
|---|---|
| [Arsitektur](../ARCHITECTURE.md) | Codemap, batas lapisan, dan invariant. |
| [Model keamanan tenant](explanation/tenant-security-model.md) | Konteks request, principal, RLS, audit, dan data pribadi. |
| [Model ancaman](explanation/threat-model.md) | Aset, pelaku, batas kepercayaan, dan tes yang membuktikan setiap kontrol. |
| [Kepentingan setiap peran](explanation/role-interests.md) | Kebutuhan Staff, Supervisor, Manager, dan Admin, serta prinsip bahwa papan tidak menahan pekerjaan Staff. |
| [Aturan domain](explanation/domain-rules.md) | Check-in KPI, pekerjaan terbuka, draf dan komentar knowledge, serta batas impor dan dokumen. |
| [Konkurensi dan urutan lock](explanation/concurrency-and-locks.md) | Urutan lock dan pemeriksaan ulang untuk penulisan yang menyentuh banyak baris. |

## Keputusan

[Keputusan arsitektur](decisions/README.md) dicatat sebagai ADR bernomor, satu keputusan per file.

## Desain dan journey

| Dokumen | Isi |
|---|---|
| [Pedoman UI/UX](design/README.md) | Aturan tampilan, interaksi, penulisan UI, dan glosarium. |
| [User journey](journeys/README.md) | Aturan journey, indeks ID, dan katalog per role. |

## Rencana

| Dokumen | Isi |
|---|---|
| [Peta layar per journey](plans/web-screen-map.md) | Role, route, tujuan, dan isi setiap layar web. |
| [Rencana API](plans/api-plan.md) | Arah, journey acuan, struktur kode dan model data awal, fase, dan risiko API. |
| [Rencana web](plans/web-plan.md) | Arah, struktur kode awal, fase, dan risiko aplikasi web. |
| [Integrasi Ecopa](../apps/api/ECOPA.md) | SSO, webhook, onboarding, dan rekonsiliasi. |

## Log

[Log](log/README.md) memuat hasil pengukuran performa.
