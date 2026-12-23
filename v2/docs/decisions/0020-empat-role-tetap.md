# 0020. Empat role tetap

Status: Diterima, diganti sebagian oleh [0049](0049-divisi-sebagai-workspace-dengan-role-per-workspace.md)

## Konteks

Hak akses Palemo diturunkan dari journey staff, supervisor, manager, dan admin. Role tambahan
memperumit otorisasi tanpa journey yang membutuhkannya.

## Keputusan

- V1 punya empat role organisasi: `admin`, `manager`, `supervisor`, dan `staff`. Tidak ada role lain.
- Urutan pembangunan mengikuti alur kerja: Admin, lalu Supervisor (objective dan KPI), lalu Staff,
  lalu review.
- `platform_admin` mengelola pengaturan instalasi, bukan data tenant. Flag ini ditambahkan bersama
  integrasi Ecopa dan terpisah dari role organisasi.

## Konsekuensi

- Tidak ada role executive. Ringkasan lintas divisi dilihat oleh manager dan admin (lihat
  [0022](0022-supervisor-per-divisi-manager-global-review-per-task.md)).
