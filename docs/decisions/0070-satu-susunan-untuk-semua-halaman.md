# 0070. Satu susunan untuk semua halaman

Status: Diterima (2026-12-24), diganti sebagian oleh
[0081](0081-bilah-samping-daftar-dan-pembaca.md) dan [0088](0088-ruang-strategi.md). Diterapkan 2026-12-26.

Bagian yang diganti 0081: isi bar, lebar halaman, panel kanan objective dan KPI, dan tombol **Filter** di semua
halaman. Satu komponen susunan tetap wajib.

Bagian yang diganti 0088: pilihan **Objective**, **KPI**, **Peta**, dan **Anggota** di halaman Divisi.

Mengganti sebagian [0065](0065-halaman-divisi-berpusat-pada-misi.md) dan
[0066](0066-kpi-saya-sebagai-lembar-isian.md): daftar bergaris tanpa kartu.

## Konteks

Halaman dirancang ulang satu per satu, sehingga ada dua gaya. Detail task, Divisi, KPI saya, dan Kinerja
memakai bar tipis; halaman lain memakai judul 36 px dengan jarak tepi 72 px. Daftar ada yang bergaris dan ada
yang dalam kartu putih, dan isi KPI saya berhenti di 1.080 px.

## Keputusan

- Semua halaman memakai **satu komponen susunan** yang sama:
  - **bar tipis 48 px**: judul (dan tautan kembali) di kiri; pilihan, **⋯**, dan aksi utama di kanan;
  - isi **selebar layar** dengan jarak tepi yang sama; teks panjang dan form tetap punya lebar baca;
  - **daftar dan tabel dalam kartu putih**. Di Divisi setiap misi satu kartu; di KPI saya **Perlu diisi** dan
    **KPI lainnya** masing-masing satu kartu.
- Filter memakai satu tombol **Filter** seperti Divisi, bukan deretan pilihan bertumpuk.
- **Detail proyek, objective, dan KPI** mengikuti susunan Detail task: bar tipis, isi di tengah, dan panel
  properti di kanan yang bisa ditutup.
- Lebar isi: Detail proyek, objective, dan KPI 1.152 px di tengah; papan proyek selebar layar; Detail task
  768 px; form dan pengaturan 768 px, rata kiri dengan judul.
- Papan tugas tetap langsung di latar halaman, dengan bar yang sama.
- Halaman baru wajib memakai komponen ini.
