# 0007. HTTP dengan `net/http` standar

Status: Diterima

## Konteks

API v2 adalah REST di atas HTTP. Router pihak ketiga menambah dependensi, sedangkan `net/http` sejak
Go 1.22 sudah mendukung pola route dengan method dan parameter path.

## Keputusan

- API memakai `net/http` standar dengan routing pola Go 1.22+ dan middleware berbentuk
  `func(http.Handler) http.Handler`.
- `ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout`, dan `IdleTimeout` selalu di-set eksplisit.
- Setiap route membatasi body dengan `http.MaxBytesReader` (`413`).
- Server berhenti dengan graceful shutdown (`signal.NotifyContext` dan `Server.Shutdown`).

Alternatif: chi v5 hanya bila route group dibutuhkan. gin dan echo tidak dipakai.

## Konsekuensi

- Tidak ada dependensi router.
- Nilai nol pada timeout berarti tanpa batas, jadi semua timeout wajib diisi. Nilainya ada di
  [Perilaku HTTP API](../reference/api-http-behavior.md).
