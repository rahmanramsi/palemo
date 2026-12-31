# 0100. Percobaan ulang memeriksa hak saat ini

Status: Diterima (2027-01-01)

## Konteks

- Request dengan `Idempotency-Key` yang sama mendapat jawaban tersimpan sampai 24 jam, tanpa menjalankan handler.
- Izin banyak operasi baru diperiksa di handler. Orang yang sudah dikeluarkan dari divisi atau turun peran masih bisa
  membaca jawaban lamanya.

## Keputusan

- Jawaban disimpan bersama hak pemanggil saat itu: peran organisasi, admin platform, dan peran per divisi.
- Bila salah satu hak itu hilang atau turun, percobaan ulang dijawab `403 forbidden`. Hak yang bertambah tidak berpengaruh,
  dan admin organisasi tetap mendapat jawaban tersimpan.
- Hak disimpan di `idempotency_keys.response_headers` dengan nama `actor_rights` dan tidak pernah dikirim ke klien, jadi
  tidak perlu migrasi.

## Konsekuensi

- Klien yang mengulang request setelah haknya turun tidak tahu apakah request pertama berhasil. Klien memuat ulang data
  untuk mengetahuinya.
- Jawaban yang disimpan sebelum aturan ini berlaku diputar ulang seperti biasa sampai kedaluwarsa.
