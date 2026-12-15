# 0033. Skill sebagai patokan kerja UI

Status: Diterima

## Konteks

Pedoman tertulis ada di [Pedoman UI/UX](../design/README.md). Agen dan developer juga membutuhkan
patokan praktis untuk tugas UI tertentu, seperti animasi, layout shift, dan penulisan teks.

## Keputusan

Saat mengerjakan UI, agen dan developer memakai skill berikut sebagai patokan. Sumber utamanya
`github.com/emilkowalski/skills` (MIT, Emil Kowalski). Skill ini adalah panduan praktisi, bukan
standar. Bila bertentangan dengan WCAG 2.2 atau `specs/05-security-performance-standards.md`, standar
yang menang.

| Saat | Skill |
|---|---|
| Membangun layar atau komponen baru | `emil-design-eng`, `mobile-native`, `better-layout`, `better-typography` |
| Warna dan tema dari gaya lama | `better-colors` (kontras, token semantik) |
| Teks UI `en`/`id`, pesan error, empty state | `better-writing` |
| Menambah animasi | `animate`, dan `find-animation-opportunities` untuk menilai perlu atau tidak |
| Dialog, drawer, sheet | `interrupt-ui`, `gestures` |
| Mencegah layout shift | `fix-layout-shift` |
| Sebelum layar dianggap selesai | `break-ui` (data terburuk), `better-accessibility`, `review-animations`, `better-interface` (gabungan) |
| Audit berkala seluruh web | `improve-animations`, `remove-animations` |
| Menyimpan koreksi selera desain sebagai aturan | `learn-taste` |

## Konsekuensi

- Skill dipasang di level user (`~/.claude/skills`) dari commit `8191efe`.
- Harness yang dibuat skill, mis. `fix-layout-shift`, tidak di-commit sebagai tes (lihat
  [0030](0030-layar-web-tanpa-tes-otomatis.md)).
