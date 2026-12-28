# 0003. Rollback migrasi 000037 tidak mengembalikan byte dokumen ke PostgreSQL

Status: Diterima. CLI pemindahan yang disebut di sini sudah dihapus bersama dokumen Word
([0064](0064-canvas-editor-menggantikan-wordcraft.md)).

## Konteks

Byte dokumen Knowledge pindah dari kolom `knowledge_documents.content` ke object storage. Pemindahan
memakai pola expand/contract dalam dua migrasi:

- `000036` membuat tabel `knowledge_document_versions` dan pointer
  `knowledge_documents.current_version_id`, lalu menjadikan `content` dan kolom metadata lama
  nullable.
- `000037` menghapus `content`, `media_type`, `size_bytes`, `sha256`, `extraction_status`,
  `reading`, dan trigger `knowledge_documents_legacy_write`, lalu menjadikan `current_version_id`
  `NOT NULL`.

Di antara kedua migrasi, CLI `palemo-api knowledge migrate-documents` menyalin setiap dokumen ke
object storage dan memverifikasi SHA-256-nya. Setelah `000037`, dokumen baru hanya ada di object
storage.

Rollback `000037` tidak boleh kehilangan dokumen. Migrasi SQL hanya bekerja di database, sedangkan
byte dokumen kini ada di object storage.

## Keputusan

- Up `000037` menolak berjalan (`SQLSTATE 23514`) bila masih ada baris tanpa pointer, atau baris
  dengan `content` yang SHA-256-nya tidak punya versi pada item itu.
- Down `000037` hanya mengembalikan kolom yang dihapus sebagai nullable, dengan CHECK dan trigger
  yang sama dengan `000036`, tanpa isi. Byte dokumen tetap di object storage dan tetap dilayani
  lewat pointer.
- Down `000036` menolak (`check_violation`) bila ada dokumen yang hanya ada di object storage
  (`content IS NULL`), karena rollback itu akan kehilangan dokumen.
- Biner API baru berjalan benar di skema `000036` maupun `000037`.

## Konsekuensi

- Rollback `000037` tidak kehilangan data, karena API tetap membaca dokumen lewat
  `current_version_id`.
- Rollback sampai sebelum `000036` ditolak setelah ada dokumen yang hanya tersimpan di object
  storage.
- Up `000037` atau down `000036` yang ditolak meninggalkan database berstatus dirty. Langkah
  pemulihannya ada di [Siapkan object storage dokumen Knowledge](../how-to/object-storage.md#database-yang-tertahan-sebelum-000037).
