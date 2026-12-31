# 0103. Kueri direncanakan menurut parameternya

Status: Diterima (2027-01-01)

## Konteks

- Kueri daftar memakai sakelar seperti `@by_project`, sehingga rencana terbaiknya bergantung pada nilai parameter.
- Dengan prepared statement bernama, Postgres bisa beralih ke rencana umum setelah lima eksekusi pada koneksi yang sama. Pada
  12.000 tugas per divisi, satu jalur papan lalu membaca seluruh divisi, bukan 51 baris lewat indeks urutan.
- `plan_cache_mode = force_custom_plan` juga berlaku di dalam fungsi SQL. Fungsi yang dipanggil per baris direncanakan ulang
  setiap kali, dan hitungan tugas per proyek menjadi puluhan kali lebih lambat.

## Keputusan

- Pool API memakai `pgx.QueryExecModeCacheDescribe`: tipe parameter disimpan, tetapi setiap kueri direncanakan dengan nilainya.
- Fungsi SQL dan trigger tetap memakai cache rencana bawaan Postgres.
- `make load-budgets` mengulang setiap permintaan sebelum mengukur, sehingga rencana umum yang buruk ikut tertangkap.

## Konsekuensi

- Setiap kueri membayar waktu perencanaan, sekitar 1–2 ms untuk kueri papan.
- Pool lain yang membaca data yang sama, misalnya pada alat uji, harus memakai `db.PlanPerParameters`.
