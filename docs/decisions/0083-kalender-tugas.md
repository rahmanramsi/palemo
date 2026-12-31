# 0083. Kalender tugas

Status: Diterima (2026-12-31). Diterapkan di kode.

Mengganti sebagian [0081](0081-bilah-samping-daftar-dan-pembaca.md): Tugas punya dua tampilan. Tugas kini punya
tampilan **Papan**, **Daftar**, dan **Kalender**. **Papan** tetap bawaannya.

Alternatif **panel tanpa tenggat** yang ditolak di sini hanya berlaku untuk Kalender. Timeline proyek memilikinya
([0090](0090-timeline-proyek.md)).

Mengganti sebagian [0055](0055-sub-task-menggantikan-checklist.md): sub-tugas hanya tampil di induknya. Sub-tugas
milik pemirsa kini juga tampil di **Kalender** pada **Ditugaskan ke saya**.

## Konteks

Papan menunjukkan status, dan Daftar menunjukkan urutan. Keduanya tidak menunjukkan pekerjaan yang menumpuk di
minggu yang sama atau tugas yang berjalan beberapa hari. Menggeser jadwal berarti membuka tugas satu per satu.

Satu divisi bisa punya ratusan tugas terbuka, jadi kalender tidak boleh memuat semuanya sekaligus.

## Keputusan

### Isi

- **Kalender** tersedia di **Semua tugas**, **Ditugaskan ke saya**, dan **Diikuti**, dengan pencarian dan filter
  yang sama kecuali **Tenggat**, karena tanggal sudah dipilih lewat kalender.
- Isinya tugas terbuka yang punya tenggat. Tugas yang diarsipkan dan tugas di proyek tertutup tidak tampil.
- Setiap tugas adalah batang dari tanggal mulai sampai tenggat. Tanpa tanggal mulai, batangnya satu hari di
  tenggatnya.
- Warna batang mengikuti status. Terlambat berwarna merah dan selalu disertai ikon.
- Sub-tugas hanya tampil di **Ditugaskan ke saya**, dengan nama induknya.

### Skala dan alamat

- Skalanya **Minggu** dan **Bulan**. Skala terakhir diingat per perangkat.
- Skala dan tanggal ada di alamat: `?mode=calendar` dengan `week`, atau `month` dan `since`. Menggulir atau
  berpindah tanggal mengganti entri riwayat, tidak menambahnya.
- **Bulan** bergulir terus ke atas dan ke bawah.
- Tugas dibuka di halamannya sendiri. Kembali memulihkan skala, tanggal, posisi gulir, dan fokus.

### Mengubah dari kalender

- Menyeret batang menggeser tanggal mulai dan tenggat dalam satu perubahan. Menyeret ujung kanannya hanya
  mengubah tenggat, dan tidak bisa melewati tanggal mulai.
- Tenggat juga bisa diubah tanpa seret, lewat menu batang (WCAG 2.2 SC 2.5.7).
- Centang di batang menyelesaikan tugas atau mengajukan review, menurut aturan tombol utama tugas itu.
- **+** di sebuah hari membuat tugas dengan tenggat hari itu. Isiannya tetap terbuka untuk tugas berikutnya.
  Judul yang belum disimpan bertahan saat berpindah hari, minggu, bulan, atau skala.
- Tugas baru yang tidak cocok dengan filter aktif tidak tampil.
- Semua perubahan tanggal dan status punya **Urungkan**, dan mengikuti izin, kunci, dan pemeriksaan versi yang
  sama dengan halaman tugas.

### Pembacaan data

- `GET /tasks` menerima `range_from` dan `range_to`, inklusif, paling banyak 42 hari. Hasilnya tugas yang rentang
  mulai sampai tenggatnya bersinggungan dengan rentang itu.
- Web memuat kalender per potong 6 minggu dan hanya menggambar minggu di sekitar layar.
- Satu potong mula-mula memuat paling banyak 300 tugas. Bila masih ada, kalender menampilkan **Sebagian tugas belum
  tampil** dan **Muat lainnya**.
- `include_subtasks` hanya diterima bila `assignee_id` adalah pemanggil sendiri.

### Ponsel

- Ponsel menampilkan bulan atau minggu ringkas dengan titik di hari yang berisi, lalu daftar tugas untuk hari yang
  dipilih (`day`).
- Tanggal diubah lewat menu tugas. Tidak ada seret.
- **Buat tugas** mengisi tenggat dengan hari yang dipilih.

## Konsekuensi

- Tidak ada migrasi. Rentang tanggal memakai indeks tenggat per divisi yang sudah ada.
- Tugas tanpa tenggat tidak terlihat di kalender. **Papan** dan **Daftar** tetap menampilkannya.
- Pembaruan langsung ([0041](0041-pembaruan-langsung-lewat-sse.md)) ikut memperbarui kalender. Selama batang diseret,
  pembaruan ditahan sampai batang dilepas.
- Tinjau ulang batas 300 tugas per potong bila ada divisi yang rutin mencapainya.

## Alternatif yang ditolak

- **Memuat semua tugas divisi**: tidak terbatas, dan melambat seiring bertambahnya tugas.
- **Panel tugas tanpa tenggat di samping kalender**: mengurangi lebar hari, dan **Daftar** sudah bisa menyaringnya.
- **Legenda warna**: status sudah ada di ikon, tooltip, dan nama aksesibel batang.
