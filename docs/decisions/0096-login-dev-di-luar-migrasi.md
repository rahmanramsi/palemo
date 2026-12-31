# 0096. Login dev di luar migrasi

Status: Diterima (2027-01-01)

## Konteks

- Login dev memakai fungsi `SECURITY DEFINER` yang mencari user lintas tenant dari email.
- Fungsi itu dibuat oleh migrasi, jadi database production ikut memuatnya. Yang mencegah pemakaiannya hanya hak
  `EXECUTE` yang tidak diberikan.

## Keputusan

- Migrasi tidak memuat fungsi login dev, dan lint migrasi menolaknya.
- SQL fungsinya ada di `internal/auth/devlogindb`. Hanya `make seed-dev` dan tes yang memasangnya, dan pemasangnya
  menolak selain `APP_ENV=development` atau `test`.
- API dengan `APP_ENV=production` memeriksa database saat start dan berhenti bila ada fungsi berawalan `auth_dev_login`
  di skema mana pun. Bila pemeriksaannya gagal, API juga berhenti.
- Login dev tetap hanya ada di biner dengan tag `devlogin` dan hanya aktif di `APP_ENV=development`.

## Konsekuensi

- Biner dan database production sama-sama tidak memuat login dev.
- Database dev tidak bisa dijadikan database production.
- Database dev baru membutuhkan `make seed-dev` sebelum login dev berfungsi.
