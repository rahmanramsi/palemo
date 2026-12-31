# 0014. Background job dengan River

Status: Diterima, belum diterapkan

## Konteks

Fitur seperti laporan PDF dan webhook keluar butuh pekerjaan di latar. Job tidak boleh hilang dan
tidak boleh terkirim untuk data yang di-rollback.

## Keputusan

- Fase awal tidak memakai background job.
- Saat PDF atau webhook keluar dibangun, job memakai River (antrean di PostgreSQL). Job disisipkan
  dengan `InsertTx` di transaksi yang sama dengan perubahan data dan audit.
- Redis tidak dipakai.

Alternatif: asynq (Redis).

## Konsekuensi

- Hanya satu infrastruktur data: PostgreSQL.
- River masih versi 0.x dan sebagian fiturnya ada di versi Pro berbayar.
