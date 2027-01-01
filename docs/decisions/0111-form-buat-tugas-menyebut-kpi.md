# 0111. Form buat tugas menyebut KPI

Status: Diterima (2027-01-01)

Mengganti nama properti **Bagian dari** di [0060](0060-ubah-task-langsung-dan-review-di-detail-task.md) dan
[0061](0061-informasi-tampil-hanya-bila-berguna.md).

## Konteks

- Tugas bisa dihubungkan ke KPI, tetapi isiannya bernama **Bagian dari** dan bernilai **Tidak ada**. Nama itu tidak
  menyebut KPI, sehingga orang mengira fiturnya tidak ada.
- Isian ditumpuk satu per baris. Deskripsi, reviewer, dan **Perlu review** baru terlihat setelah menggulir.
- Asana dan Linear selalu menampilkan proyek di form buat. Di Asana kaitan ke tujuan hanya dibuat dari halaman tujuannya,
  dan pengguna forumnya meminta jalan dari tugas.

## Keputusan

- Nama isian dan propertinya **KPI atau proyek** di form buat, Detail tugas, antrean review, dan seri berulang.
- Di form buat, isian itu tepat di bawah judul dan selalu terlihat.
- Daftarnya mendahulukan KPI yang PIC-nya pengguna, lalu KPI lain, lalu proyek.
- Isian yang sering dipakai berada di atas deskripsi; reviewer, prioritas, dan **Ulangi** di bawahnya. Semuanya terlihat,
  dua per baris.
- Form ini tidak memakai "* Wajib" dan tidak menjelaskan bahwa PIC berasal dari divisinya.

## Konsekuensi

- Membuka daftar memakai tiga permintaan, bukan dua, masing-masing paling banyak 20 baris.
- Form ini menjadi pengecualian aturan satu kolom dan batas 4 field untuk dialog.
- Nama yang lebih panjang memakan lebih banyak tempat di panel properti dan kolom antrean review.
- API tidak berubah. Batas menghubungkan KPI tahun yang ditutup tetap di server.
