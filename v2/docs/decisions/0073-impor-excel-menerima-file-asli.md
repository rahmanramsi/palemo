# 0073. Impor Excel menerima file asli

Status: Diterima. Aturan proyek adalah keputusan pemilik (2026-12-26). Aturan lain adalah pilihan
implementasi dan menunggu konfirmasi pemilik. Diterapkan 2026-12-26, tanpa migrasi.

## Konteks

Setiap file tahunan divisi harus dirapikan dengan tangan sebelum bisa diimpor: objective tanpa misi, KPI
bernomor atau berkode, sel gabungan, sheet per orang, beberapa PIC dalam satu sel, frekuensi mingguan, dan
baris tanpa objective. Hak akses, batas ukuran, dan sifat semua-atau-tidak-sama-sekali tidak boleh berubah.

## Keputusan

### Keputusan pemilik: baris tanpa objective menjadi proyek

- Baris "KPI Detail" tanpa objective menjadi proyek di divisi itu, dari 1 Januari sampai 31 Desember tahun
  impor. Key activity-nya menjadi task proyek.
- Membuatnya perlu hak `project.create` yang sudah ada. Admin tidak memilikinya, kecuali sebagai anggota
  divisi. Tanpa hak itu, proyek dan task-nya berstatus **Dilewati** dan baris lain tetap diimpor.
- Mengimpor file yang sama dua kali tidak membuat proyek atau task kedua.

### Pilihan implementasi: menunggu konfirmasi pemilik

Proyek:

- Proyek dicocokkan lewat nama di divisi itu, di antara proyek yang tanggalnya beririsan dengan tahun
  impor. Proyek yang sudah ada tidak diubah. Task baru untuk proyek yang sudah ditutup dilewati.
- Baris yang teks objective-nya tidak dikenal dan hanya berisi teks KPI juga dibaca sebagai proyek: teks
  objective menjadi nama proyek dan teks KPI menjadi task. Baris yang berisi target atau data lain tetap
  menjadi kesalahan.
- PIC proyek tidak diimpor dan memberi peringatan.

Misi dan pencocokan:

- Objective baru tanpa misi memakai satu-satunya misi, atau misi yang nomornya sama dengan nomor
  objective, atau misi pertama. Pratinjau menampilkan misi yang dipakai. Misi objective yang sudah ada tidak
  diubah.
- Objective yang teksnya berbeda dicocokkan lewat kode berhuruf (`G1`), bukan lewat angka saja.
- "KPI Utama" dicocokkan lewat "No KPI Detail", nama persis, nama tanpa nomor, kode (`K1` sama dengan
  `K01`), lalu kata. Pencocokan lewat kode atau kata memberi peringatan.
- Sheet "KPI Detail Nama" dibaca hanya bila tidak ada sheet "KPI Detail". Bagian "KPI Utama" milik orang
  yang tidak punya sheet dilewati dengan peringatan.

Isi:

- Satu KPI boleh memakai beberapa baris: baris di bawahnya yang hanya berisi key activity menjadi task KPI
  itu, dengan PIC sendiri.
- PIC dipisah dengan `,`, `;`, `&`, atau "dan". Sapaan seperti Mas dan Pak diabaikan. Nama yang tidak cocok
  dengan tepat satu anggota aktif memberi peringatan dan tidak diisi. Nama yang cocok tetap diisi.
- Mingguan dan dua mingguan menjadi bulanan. Kata aslinya disimpan di definisi KPI.
- Baseline KPI yang menjumlahkan periodenya disimpan di definisi. Batas maksimal KPI pantauan baru tanpa
  baseline juga disimpan di definisi.
- KPI tanpa agregasi yang punya baseline dan bukan persen memakai **Terakhir**.
- Target persen menentukan satuan `%`, meskipun "KPI Utama" menulis satuan lain. Agregasi **Total** pada KPI
  persen menjadi **Rata-rata**.
- Key activity di atas 200 karakter memakai kalimat pertama sebagai judul dan teks lengkap sebagai
  deskripsi. Bila kalimat pertama masih terlalu panjang, judul dipotong di batas kata.
- Task yang sudah ada tidak diubah saat impor ulang.

## Konsekuensi

- Kelima file asli bisa diimpor tanpa disunting, tetapi hasilnya perlu dibaca di pratinjau: misi, agregasi,
  dan objective untuk KPI pantauan bisa berbeda dari yang dimaksud.
- Mengganti nama proyek, KPI, atau task di Palemo membuat impor ulang membuat data baru, seperti sebelumnya.
- Batas ukuran file, sheet, baris, dan memori tetap. Semua sheet "KPI Detail Nama" berbagi satu batas 2.000
  baris, dan jumlah sel gabungan yang dibaca dibatasi.
- Kontrak API bertambah: entitas `project`, status `skipped`, jumlah `skipped`, dan kode peringatan baru.
- Ekspor tidak memuat proyek.
