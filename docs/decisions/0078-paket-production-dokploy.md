# 0078. Paket production untuk Dokploy

Status: Diterima (2026-12-26), diganti sebagian oleh
[0092](0092-dokumen-pengetahuan-memakai-tiptap.md): build tidak lagi memakai token atau repo editor. Uji di server
sungguhan belum dilakukan.

## Konteks

Palemo dipasang di satu server milik sendiri lewat Dokploy, yang mengatur domain, HTTPS, dan Traefik. Kode editor
dokumen ada di repo privat, sedangkan repo Palemo publik. Di luar development API menolak object store tanpa `https`.

## Keputusan

- **Dibangun di server.** Dokploy membangun image dari git. Token baca untuk repo editor diberikan sebagai build secret
  BuildKit (`build.secrets`), sehingga tidak masuk ke layer, build argument, atau log. Tidak ada registry.
- **Satu image aplikasi** berisi API tanpa login dev, aplikasi web, editor dokumen, dan migrasi. `migrate` memakai isi
  yang sama sebagai `palemo_owner`. Container `palemo` hanya menerima password `palemo_app`.
- **Image PostgreSQL sendiri**, yaitu image resmi ditambah skrip role yang juga dipakai di development dan skrip pemulihan.
  Dengan begitu tidak ada file repo yang di-mount ke container.
- **TLS ke object store tetap wajib.** Sertifikat dibuat saat start pertama ke volume dan hanya berlaku untuk nama
  `palemo-seaweedfs`. Sertifikat itu bukan CA. Hanya container `palemo` yang mempercayainya, lewat `SSL_CERT_DIR`, tanpa perubahan kode.
- **Dua jaringan.** Database dan object store hanya ada di jaringan internal tanpa jalan ke luar. Dokploy memasang
  `dokploy-network` hanya ke `palemo`. **Isolated Deployment** tidak dipakai, karena memasukkan semua layanan ke jaringan Traefik.
- **Nama host khusus** (`palemo-postgres`, `palemo-seaweedfs`), supaya layanan `postgres` milik aplikasi lain di
  `dokploy-network` tidak pernah menjawab koneksi Palemo.

## Konsekuensi

- Server butuh memori untuk membangun image, dan token editor harus diperbarui sebelum kedaluwarsa.
- Token dan rahasia lain tersimpan di Dokploy dan di `.env` di server. `.dockerignore` hanya mengizinkan file yang
  dibutuhkan, sehingga `.env` tidak ikut ke build.
- Image berisi editor privat dan tidak boleh dikirim ke registry publik.
- Cadangan PostgreSQL dari Dokploy dibuat tanpa hak akses dan pemilik. Pemulihannya harus lewat
  `palemo-restore-database`, bukan tombol Restore.
- Koneksi ke database di jaringan internal tidak dienkripsi. Tinjau ulang bila database pindah ke server lain.
