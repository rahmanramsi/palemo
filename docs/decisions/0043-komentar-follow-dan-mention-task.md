# 0043. Komentar, follow, dan @mention di task

Status: Diterima, diganti sebagian oleh [0052](0052-sematkan-ikuti-tunda-dan-urungkan.md)

Diperluas oleh [0085](0085-satu-editor-teks.md): kolom input komentar menjadi editor berformat.

## Konteks

Diskusi task sebelumnya berlangsung di luar Palemo. Task mendapat komentar, follow, dan @mention. Rinciannya ada di
[riset kolaborasi task](../../apps/web/research/task-collaboration.md) bagian B1, B3, dan B4.

## Keputusan

### Siapa boleh berkomentar

Aksi `task.comment` diizinkan untuk tim task: PIC, reviewer, pembuat, anggota project (task
project), anggota divisi (task lepas dan task KPI), serta supervisor divisi, manager, dan admin.
Pembaca lain hanya membaca komentar. Task di project atau KPI yang diarsipkan tidak bisa dikomentari.
Respons daftar komentar membawa `can_comment` sebagai petunjuk tampilan; server memeriksa ulang.

### Komentar

- Isi Markdown, paling banyak 4.000 karakter, dirender dengan `SafeMarkdown` (tanpa HTML, URL
  disaring, gambar luar menjadi tautan).
- Urutan kronologis, pagination kursor (`GET /tasks/{id}/comments`, 100 per halaman).
- Penulis boleh mengedit (`PATCH` dengan `If-Match`). Teks lama disimpan di `task_comment_revisions`
  (50 terakhir dapat dibaca) dan komentar menampilkan **Diedit**.
- Penulis atau admin boleh menghapus. Penghapusan bersifat lunak: isi dikosongkan, revisi dan mention
  dihapus, dan posisi komentar menampilkan **Komentar dihapus**.
- Pembuatan memakai `Idempotency-Key`. Pembuatan, pengeditan, dan penghapusan dicatat di audit
  dengan entitas `task_comment`. Audit menyimpan panjang teks dan jumlah mention, bukan isi komentar.
- Rate limit 30 komentar per menit per user.

### @mention

- Mention disimpan sebagai token `@[user:<uuid>]` di isi dan baris `task_comment_mentions`, paling
  banyak 20 per komentar. Nama ditampilkan dari data user saat dibaca.
- Orang yang di-mention harus bisa membaca task. Bila tidak, server menolak dengan `422`, field
  `body`, kode `mention_not_allowed`. Server tidak memperluas akses dan tidak memberi tahu siapa
  yang tidak punya akses.
- `GET /tasks/{id}/mention-candidates?q=` hanya mengembalikan orang yang bisa membaca task, dibatasi
  tenant dan lingkup task, paling banyak 20, dengan rate limit pencarian. Tanpa `q`, hasilnya hanya
  peserta task, sehingga daftar orang tidak bisa diurutkan habis.

### Follow

- Otomatis lewat trigger database: pembuat, PIC, dan reviewer saat ditambahkan. Pemberi komentar dan
  orang yang di-mention diikutkan oleh service komentar.
- `PUT /tasks/{id}/follow` dan `DELETE /tasks/{id}/follow` mengubah status untuk diri sendiri.
  Unfollow menyimpan `muted_at`, sehingga trigger otomatis tidak mengikutkan orang itu lagi. Mention
  berikutnya mengikutkannya kembali.
- Migrasi `000048` mengisi pengikut untuk task terbuka yang sudah ada, per tenant.

### UI

- Bagian **Komentar** di detail task: daftar, satu kolom input dengan autocomplete `@`, dan tombol
  **Ikuti**/**Berhenti ikuti** di header bagian, bukan tombol primary.
- Draf komentar disimpan di `sessionStorage` per task, sehingga bertahan saat muat ulang tetapi tidak
  tersisa setelah tab ditutup.
- Tautan notifikasi komentar membuka task dan menyorot komentar itu.

## Konsekuensi

- Lampiran, reaksi, balasan berutas, dan email ditunda.
- Komentar yang lebih lama dari 100 komentar pertama perlu **Muat komentar berikutnya** sebelum bisa
  disorot dari notifikasi.
