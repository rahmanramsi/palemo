# 0087. Konsol admin terpisah

Status: Diterima (2026-12-31). Diterapkan di kode.

Mengganti sebagian:

| ADR | Bagian yang diganti |
|---|---|
| [0081](0081-bilah-samping-daftar-dan-pembaca.md) | Submenu **Organisasi** dan grup **Instalasi** |
| [0050](0050-shell-rail-ruang-organisasi-panel-work-laci-ponsel.md) | Alamat halaman ruang Organisasi. Bagian **Hak akses** tetap berlaku |

## Konteks

Pengguna, divisi, log audit, dan pengaturan organisasi dipakai admin sesekali. Di menu utama, halaman itu bercampur
dengan pekerjaan harian, dan pemilih divisi tampil di halaman yang berlaku untuk seluruh organisasi.

## Keputusan

- Halaman admin berada di shell sendiri dengan tanda **Admin** dan nama organisasi. Menunya: **Pengguna**,
  **Divisi**, **Log audit**, **Pengaturan**, **Ecopa**, lalu **Buka Palemo**.
- Konsol tidak punya rel, pemilih divisi, **Cari** di panel, dan lonceng.
- Konsol dibuka lewat **Konsol admin** di menu akun, di tab yang sama. **Buka Palemo** kembali ke halaman aplikasi
  yang terakhir dibuka.
- Menu tampil sesuai izin. Admin platform yang bukan admin organisasi mendapat **Integrasi Ecopa** di menu akun dan
  hanya melihat **Ecopa** di konsol.
- Selain admin, alamat konsol menampilkan halaman terbatas.

| Alamat | Halaman | Alamat lama yang dialihkan |
|---|---|---|
| `/admin/users` | Pengguna | `/users` |
| `/admin/divisions` | Divisi | `/org` |
| `/admin/divisions/{id}` | Tim dan supervisor satu divisi | `/org/divisions/{id}` |
| `/admin/audit` | Log audit | `/audit` |
| `/admin/settings` | Pengaturan | `/org/settings` |
| `/admin/ecopa` | Integrasi Ecopa | `/platform/ecopa` |

- Alamat lama membawa filter dan bagian halamannya. Manager yang membuka `/org` diarahkan ke **Daftar divisi** di
  `/divisions`, dan `/org/divisions/{id}` ke `/divisions/{id}` yang hanya bisa dibaca.

## Konsekuensi

- Hak di server tidak berubah. Pemisahan ini hanya soal letak halaman.
- Manager tetap bisa mencari divisi lewat **Cari** dan **Daftar divisi** di menu ⋯ halaman Tujuan.
- Tautan yang tersimpan dan tautan di notifikasi lama tetap membuka halaman yang benar.

## Alternatif yang ditolak

- **Ruang keempat di rel**: rel berbeda menurut role, dan pengaturan organisasi tampak setara dengan pekerjaan harian.
- **Konsol di tab baru**: tab bertambah setiap kali dibuka, dan Kembali tidak bisa dipakai.
- **Domain atau aplikasi terpisah**: butuh sesi dan rilis sendiri tanpa menambah pengamanan.
