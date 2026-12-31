# 0082. Percakapan di Detail task

Status: Diterima (2026-12-31). Diterapkan di kode.

Mengganti sebagian [0074](0074-komentar-terpisah-dan-teks-ringkas.md): nama bagian **Komentar** dan aturan
bahwa bagian itu hanya berisi komentar.

## Konteks

Pengajuan review, keputusan, dan komentar adalah pembicaraan yang sama tentang hasil kerja. Di dua bagian
terpisah, **Riwayat review** dan **Komentar**, urutannya harus disusun sendiri oleh pembaca.

## Keputusan

- Bagian bawah Detail task berjudul **Percakapan**. Isinya komentar, pengajuan, dan keputusan menurut waktu.
  Bagian **Riwayat review** dihapus.
- Pengajuan dan keputusan ditulis sebagai judul, lalu `‹nama› · ‹waktu›`, lalu catatannya. Hanya ikonnya yang
  berwarna.
- Komentar dimuat bertahap. Pengajuan dan keputusan yang lebih lama dari komentar yang dimuat muncul bersama
  komentar lamanya.
- Perubahan lain tetap di menu **⋯** › **Buka aktivitas**, seperti di 0074.
- Catatan keputusan tetap punya isiannya sendiri. Draf komentar tidak pernah menjadi catatan keputusan.

## Konsekuensi

- Seluruh pembicaraan tentang satu task terbaca di satu tempat.
- Jumlah komentar tidak lagi sama dengan jumlah baris di bagian itu.
