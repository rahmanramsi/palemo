# 0026. Tailwind, shadcn/ui, dan gaya visual aplikasi lama

Status: Diterima, diganti sebagian oleh [0058](0058-dua-belas-pemangkasan-fitur.md) dan
[0081](0081-bilah-samping-daftar-dan-pembaca.md)

Bagian yang diganti: preset tone, font, dan gaya visual aplikasi lama. Aplikasi memakai satu palet dengan aksen
Nila dan font Inter, sesuai 0081.

## Konteks

User sudah mengenal tampilan dashboard aplikasi lama. Tim ingin bergerak cepat dengan komponen siap
pakai tanpa membawa CSS lama.

## Keputusan

- Tampilan memakai Tailwind CSS 4 dan shadcn/ui (primitif Base UI, setelan bawaan shadcn) dengan ikon
  lucide-react.
- Arah visual hanya mengikuti gaya aplikasi lama, tanpa pedoman merek tambahan. Sumbernya:
  - preset tone (`--tone-primary`, `--tone-dark`, `--tone-soft`, `--tone-sidebar`, `--tone-text`,
    `--tone-on-primary`) dan tema kustom di `apps/web/src` aplikasi lama;
  - font aplikasi lama: DM Sans untuk teks dan Manrope untuk judul; angka yang berubah atau rata
    memakai Manrope karena DM Sans tidak punya tabular figures (lihat
    [Fondasi](../design/foundations.md));
  - tata letak shell dan kepadatan dashboard.
- Gaya itu ditulis ulang sebagai token tema shadcn (CSS variables), termasuk preset tone. CSS lama
  tidak disalin.

Alternatif: CSS Modules dan React Aria.

## Konsekuensi

- Terjemahan dari CSS biasa ke token Tailwind dan shadcn bisa tidak persis sama di beberapa komponen.
- Token dan kontras dijaga di [Fondasi](../design/foundations.md).
