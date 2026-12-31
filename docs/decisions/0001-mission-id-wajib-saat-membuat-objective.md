# 0001. `mission_id` wajib saat membuat objective

Status: Diterima

## Konteks

`objectives.mission_id` wajib sejak migrasi `000024`. Mencantumkan `mission_id` di `required` pada skema
`ObjectiveCreate` adalah breaking change menurut `oasdiff breaking`. Kontrak OpenAPI hanya menerima
perubahan aditif di luar jendela breaking change.

Migrasi `000024` juga membekukan `divisions.mission` (teks bebas), dan `000025` menghapus kolom itu.

## Keputusan

- `ObjectiveCreate.mission_id` tidak dicantumkan di `required`, agar perubahan tetap aditif.
- Server menegakkan field itu. Bila `mission_id` tidak ada, server membalas `422` pada field `mission_id`
  dengan kode `required`, atau `division_has_no_missions` bila divisi belum punya misi aktif.
- Klien wajib selalu mengirim `mission_id`.
- `Division.mission` (deprecated) disusun dari `division_missions`.
- Skema dipindahkan ke `required` pada jendela breaking change berikutnya.

## Konsekuensi

- Skema OpenAPI belum mencerminkan perilaku server sepenuhnya. Klien yang hanya membaca skema bisa
  mengirim request tanpa `mission_id` dan mendapat `422`.
- Saat deploy bergulir, terapkan `000025` hanya setelah tidak ada biner versi sebelum `000024` yang masih
  berjalan. `make migrate-up` selalu menerapkan semua migrasi yang tertunda. Karena itu, pada deploy
  seperti ini, jalankan dulu perintah berikut (biner dari `make tools`):

  ```sh
  .bin/migrate -path db/migrations -database "$MIGRATE_DATABASE_URL" goto 24
  ```

  Jalankan `make migrate-up` setelah semua instance diperbarui.
- Di lingkungan dev, jalankan `make migrate-up` sekali.
- Down migration `000025` menambahkan kembali kolom `divisions.mission` dan mengisinya dari misi aktif yang
  digabung dengan baris baru.
