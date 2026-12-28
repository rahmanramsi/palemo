# 0002. `If-Match` pada hapus

Status: Diterima, diganti sebagian oleh [0055](0055-sub-task-menggantikan-checklist.md) dan
[0058](0058-dua-belas-pemangkasan-fitur.md)

Bagian yang diganti 0058: `deleteProjectTemplate` dihapus bersama template project.

## Konteks

PATCH dan PUT mewajibkan `If-Match` dan membalas `428` bila header itu tidak ada. Mewajibkan `If-Match`
pada operasi hapus yang sudah ada adalah breaking change bagi kontrak OpenAPI.

## Keputusan

- Hanya `deleteKnowledge` yang mewajibkan `If-Match`.
- `deleteObjective`, `deleteKpi`, `deleteProjectTemplate`, `deleteProject`, `deleteTask`,
  `deleteChecklistItem`, dan aksi `submitTask` memakai `IfMatchOptional`: `412` bila dikirim dan basi,
  diterima bila tidak dikirim.
- Klien web wajib selalu mengirim `If-Match` pada request ini.
- Skema dipindahkan ke header wajib pada jendela breaking change berikutnya.

## Konsekuensi

- Otorisasi tetap ditegakkan, baik `If-Match` dikirim maupun tidak.
- Klien yang tidak mengirim `If-Match` bisa menghapus atau mengirim record tanpa pemeriksaan versi. Klien
  web tidak bergantung pada perilaku itu.
