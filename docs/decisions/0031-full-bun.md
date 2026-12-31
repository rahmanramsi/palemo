# 0031. Bun sebagai satu-satunya runtime web

Status: Diterima

## Konteks

Tooling web biasanya membutuhkan Node dan satu package manager. Bun menyediakan keduanya dalam satu
binary dengan instalasi yang jauh lebih cepat.

## Keputusan

- Bun 1.4.x dipakai sebagai package manager (`bun install`, lockfile `bun.lock`) dan runtime untuk
  semua script (`bun --bun vite`, `bun --bun orval`, `bunx --bun`).
- Node tidak dipasang dan tidak dipakai.
- Bila React Compiler (Babel), macro Lingui, atau Orval gagal di Bun, cari perbaikan atau alternatif
  yang berjalan di Bun. Jangan kembali ke Node.

Alternatif: Node 24.

## Konsekuensi

- Vite 8, React 19, Tailwind 4, dan TypeScript 7 sudah diuji berjalan di Bun.
- Tool yang menyarankan npm, mis. skill `fix-layout-shift` dengan `npm i -D playwright-core`, memakai
  padanan Bun (`bun add -d`).
