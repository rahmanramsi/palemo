# 0027. Konten user dirender lewat `SafeMarkdown`

Status: Diterima, diganti sebagian oleh [0063](0063-susunan-detail-task.md) (Tiptap dipakai untuk deskripsi task)

## Konteks

Konten dari user bisa berisi HTML atau skrip berbahaya. Render HTML mentah di banyak tempat sulit
diaudit.

## Keputusan

- Konten user dirender oleh satu komponen `SafeMarkdown`: Markdown tanpa HTML mentah. Bila HTML
  diperlukan, HTML disanitasi dengan DOMPurify.
- `dangerouslySetInnerHTML` dilarang di luar komponen itu. Aturan lint menegakkannya.
- Editor dipilih terpisah dan wajib di-lazy-load. Larangan memakai Tiptap dicabut oleh
  [0063](0063-susunan-detail-task.md).

## Konsekuensi

- Hanya satu tempat yang perlu diaudit untuk render konten.
- Editor dokumen knowledge adalah canvas-editor; lihat [Siapkan editor dokumen](../how-to/document-editor.md).
