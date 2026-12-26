# 0067. Nilai akhir divisi: KPI ditambah proyek

Status: Diterima (keputusan pemilik, 2026-12-24). Diterapkan di kode (migrasi `000089`).
Kalimat "Nilai akhir hanya untuk divisi" diganti oleh [0075](0075-nilai-akhir-per-orang.md).

## Konteks

Capaian divisi hanya dihitung dari KPI. Proyek adalah pekerjaan tambahan di luar KPI dan hanya tampil
sebagai jumlah yang terlambat dan berisiko.

## Keputusan

- Divisi punya **nilai akhir** = capaian KPI + nilai tambah proyek.
- Nilai tambah proyek paling banyak **20 poin** = 20 × bagian proyek yang **selesai tepat waktu**.
- Proyek tidak pernah menurunkan nilai. Divisi tanpa proyek memakai capaian KPI saja.
- Capaian KPI dan nilai tambah proyek selalu tampil di samping nilai akhir.
- Nilai akhir hanya untuk **divisi**, tidak untuk orang.
- Cara menghitung KPI, objective, dan misi tidak berubah.

- Capaian KPI yang dipakai adalah **rata-rata objective**, yang memakai bobot KPI.
- **Proyek yang dihitung**: tenggatnya di tahun itu, dan sudah lewat tenggat atau sudah selesai. Proyek yang
  masih berjalan dan belum lewat tenggat tidak dihitung.
- Proyek tepat waktu bila selesai paling lambat pada tanggal tenggatnya di zona waktu organisasi.
- **Tenggat boleh diundur sebelum lewat.** Tenggat yang diundur setelah lewat tetap dihitung terlambat.
- Proyek yang dibatalkan dan proyek tanpa tenggat tidak dihitung.
- Proyek yang tenggatnya diundur setelah lewat tetap dihitung di **tahun tenggat yang terlewat**, tidak di tahun
  tenggat barunya. (Usulan pelaksana, disampaikan ke pemilik 2026-12-24.)
- Tanggal yang sudah lewat saat dipilih dianggap salah pilih bila diperbaiki pada **hari yang sama**. Bila
  tanggal sebelumnya memang sudah lewat, proyek tetap terlambat. (Usulan pelaksana, disampaikan ke pemilik
  2026-12-24.)
- Bila belum ada KPI yang terukur, nilai akhir kosong.
- Batas capaian KPI 120% tetap berlaku, jadi nilai akhir paling tinggi 140%.

## Tampilan di Kinerja

- Satu baris per divisi: **Nilai akhir**, bar bertumpuk, **Capaian KPI**, **Proyek** ("+15 · 6 dari 8 tepat
  waktu"), dan **Perlu perhatian** (KPI berisiko, proyek terlambat) yang bisa diklik.
- Tiga kartu di atas tabel dihapus karena mengulang isi tabel.
- Bar atas tipis seperti halaman Divisi.
