# 0029. Mobile-first

Status: Diterima

## Konteks

Staff dan supervisor sering memeriksa pekerjaan dari ponsel. Layar yang dirancang untuk desktop lalu
dipersempit cenderung sulit dipakai di ponsel.

## Keputusan

- Setiap layar dirancang dari ukuran ponsel dulu, lalu diperluas ke tablet dan desktop dengan
  breakpoint Tailwind.
- Tabel lebar punya tampilan kartu di ponsel.

Alternatif: desktop-first.

## Konsekuensi

- Aturan diperiksa pada lebar 360 px dan 1280 px; lihat [Pedoman UI/UX](../design/README.md).
