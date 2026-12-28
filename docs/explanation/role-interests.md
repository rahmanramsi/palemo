# Kepentingan setiap peran

Halaman ini menjelaskan kebutuhan Staff, Supervisor, Manager, dan Admin terhadap task dan KPI, titik
tempat kebutuhan itu saling tarik-menarik, dan prinsip yang dipakai untuk memutuskan fitur. Pemilik
produk menyetujui definisi ini pada 16 Desember 2026.

Definisi ini lahir dari masalah di lapangan. Aturan papan yang ketat (review wajib sebelum Done, kartu
terkunci di In review, PIC wajib sebelum review) menahan Staff sehingga sulit melanjutkan pekerjaan
lain. Aturan itu ada untuk menjaga angka KPI, tetapi dipasang di alat kerja Staff.

## Prinsip

Papan task adalah alat kerja Staff dan tidak boleh menahan perpindahan kartu. Kepentingan Supervisor
dan Manager dipenuhi lewat Review queue, umpan balik realisasi, bukti wajib per KPI, dan cara angka
progres dihitung, bukan lewat larangan di papan.

Otorisasi tetap di backend: siapa yang boleh memindahkan atau mengubah task dibatasi oleh tenant,
divisi, status task, dan status project; task yang sudah ditutup hanya dipindahkan tim task,
supervisor divisi, manager, dan admin. Setiap perubahan tetap tercatat di audit.

## Staff

| Aspek | Isi |
|---|---|
| Tujuan | Menyelesaikan pekerjaan harian tanpa tertahan, lalu lanjut ke pekerjaan berikutnya. |
| Dari task | Tahu yang harus dikerjakan hari ini dan minggu ini, memindahkan kartu dengan bebas, memperbaiki isi task dan PIC-nya sendiri, meminta bantuan lewat komentar dan @mention, serta melampirkan hasil kerja. |
| Dari KPI | Mengisi realisasi dengan cepat, melampirkan bukti, dan melihat kontribusinya. |
| Yang mengganggu | Menunggu reviewer, aturan status yang tidak dimengerti, dan langkah tambahan sebelum bisa lanjut. |
| Journey | J-S1, J-S7, J-S10 sampai J-S15, J-K3, J-K8, J-K10 |

## Supervisor

| Aspek | Isi |
|---|---|
| Tujuan | Memastikan pekerjaan divisinya benar dan KPI divisi tercapai. |
| Dari task | Membagi dan memindahkan beban kerja, memeriksa hasil yang perlu diperiksa, dan melihat task terlambat. |
| Dari KPI | Menyusun objective dan KPI divisi, melihat KPI yang belum diisi atau terlambat, memberi umpan balik pada realisasi, dan mewajibkan bukti bila perlu. |
| Yang mengganggu | Angka progres yang tidak mencerminkan kenyataan, review yang menumpuk, dan tidak tahu siapa yang kelebihan beban. |
| Journey | J-V2 sampai J-V7, J-K1, J-K5, J-K6, J-K11, J-T1 sampai J-T3 |

## Manager

| Aspek | Isi |
|---|---|
| Tujuan | Melihat kinerja semua divisi dan bertindak lebih awal bila ada risiko. |
| Dari task | Tidak mengurus task harian; hanya menindaklanjuti yang terlambat. |
| Dari KPI | Angka capaian yang bisa dipercaya dan dibandingkan antardivisi dan antartahun, serta impor atau revisi target secara massal. |
| Yang mengganggu | Angka yang bisa naik tanpa verifikasi, dan notifikasi yang terlalu banyak. |
| Journey | J-M1 sampai J-M3, J-M6, J-R1, J-R2, J-K2, J-K9 |

## Admin

| Aspek | Isi |
|---|---|
| Tujuan | Sistem tertata, akses benar, dan setiap perubahan bisa dilacak. |
| Dari task dan KPI | Tidak terlibat sehari-hari; mengoreksi data bila perlu, termasuk tahun yang sudah ditutup. |
| Yang dikelola | Divisi, tim, user, role, retensi audit, zona waktu, dan integrasi Ecopa. |
| Yang mengganggu | Perubahan tanpa jejak, dan akses yang tertinggal setelah orang pindah atau keluar. |
| Journey | J-A1 sampai J-A8, J-W4 |

## Titik tarik-menarik

| Topik | Staff ingin | Supervisor dan Manager ingin | Pemisahan yang dipakai |
|---|---|---|---|
| Selesai | Langsung Done lalu lanjut. | Done yang terverifikasi. | Papan bebas. Task wajib review yang belum disetujui tetap di Done tanpa tanda, dan belum dihitung dalam progres KPI. |
| Review | Tidak menahan pekerjaan. | Hasil penting diperiksa. | Review berjalan di belakang. Reviewer memutuskan di Detail task, yang dibuka dari Review queue; permintaan revisi mengembalikan kartu ke In progress. |
| Isi task | Memperbaiki task tanpa menunggu pembuat atau supervisor. | Tahu siapa yang mengubah tenggat, PIC, atau reviewer. | Setiap anggota divisi boleh mengubah task terbuka, dan perubahannya tercatat di Aktivitas. Menghapus task dan mematikan review wajib tetap terbatas ([0059](../decisions/0059-anggota-divisi-boleh-mengubah-task.md)). |
| Bukti KPI | Cepat dan opsional. | Ada saat dibutuhkan. | Bukti wajib hanya untuk KPI yang dipilih supervisor. |
| Notifikasi | Hanya yang menyangkut dirinya. | Ringkasan, bukan rincian. | Inbox per orang dan ringkasan harian tim. |

## Cara memakai halaman ini

Saat merancang fitur, periksa peran mana yang dilayani dan apakah fitur itu menahan pekerjaan Staff.
Bila kepentingan dua peran bertabrakan, cari pemisahan seperti di tabel di atas sebelum menambah
larangan. Catat penyimpangan dari prinsip ini di ADR.
