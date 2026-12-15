# 0027. Konten user dirender lewat `SafeMarkdown`

Status: Diterima

## Konteks

Konten dari user bisa berisi HTML atau skrip berbahaya. Render HTML mentah di banyak tempat sulit
diaudit.

## Keputusan

- Konten user dirender oleh satu komponen `SafeMarkdown`: Markdown tanpa HTML mentah. Bila HTML
  diperlukan, HTML disanitasi dengan DOMPurify.
- `dangerouslySetInnerHTML` dilarang di luar komponen itu. Aturan lint menegakkannya.
- Editor dipilih terpisah dan wajib di-lazy-load. Tiptap tidak dipakai.

## Konsekuensi

- Hanya satu tempat yang perlu diaudit untuk render konten.
- Editor dokumen knowledge adalah Wordcraft; lihat [Siapkan editor Wordcraft](../how-to/wordcraft-editor.md).
