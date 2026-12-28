# Multica dibandingkan dengan Palemo v2

Catatan ini merangkum cara Multica menangani workspace, peran, status issue, dan review. Isinya dipakai
sebagai bahan keputusan untuk papan task, review, dan konteks divisi di Palemo v2.

Sumber: repositori `multica-ai/multica`, commit `9e965dc` (16 Desember 2026), terutama dokumentasi di
`apps/docs/content/docs/`. Multica adalah ruang kerja tim untuk agen coding (Claude Code, Codex, dan
lainnya) bersama manusia, dengan backend Go.

## Workspace adalah batas tenant

- Workspace adalah batas tertinggi. Anggota, issue, project, agen, dan riwayat run milik satu
  workspace dan terisolasi penuh dari workspace lain ([workspaces.mdx][ws]).
- Satu akun bisa bergabung ke beberapa workspace. Berpindah workspace hanya mengubah tampilan, tanpa
  memindahkan data ([workspaces.mdx][ws]).
- Di dalam workspace tidak ada divisi. Pemisahan internal dibuat lewat project:
  - Project punya `Access`: seluruh workspace, atau hanya anggota project ([projects.mdx][pr]).
  - Project privat beserta issue, komentar, dan lampirannya hanya terlihat oleh orang di daftar
    anggotanya. Bagi orang lain, project itu tidak muncul di daftar atau pencarian, dan tautannya
    dijawab not found ([projects.mdx][pr]).
  - Role workspace tidak membuka project privat: `owner` atau `admin` yang tidak ada di daftar
    anggota tidak bisa melihatnya ([members-roles.mdx][mr]).

Padanan di Palemo: workspace Multica setara dengan tenant (organisasi), dan project privat Multica
paling dekat dengan divisi. Multica juga tidak menjadikan pemisahan internal sebagai tenant.

## Peran

- Ada tiga peran workspace: `owner`, `admin`, dan `member`. Ketiganya bisa membuat issue dan
  berkomentar; bedanya hanya pada pengaturan dan pengelolaan orang ([members-roles.mdx][mr]).
- `guest` hanya bisa membaca dan berkomentar di project yang dibagikan kepadanya ([members-roles.mdx][mr]).
- Squad adalah satu agen pemimpin ditambah anggota (agen atau manusia). Pemimpin hanya
  mengarahkan pekerjaan dan tidak memberi hak akses. Satu anggota bisa ikut beberapa squad
  ([squads.mdx][sq]).

## Status issue dan review

- Setiap workspace punya tujuh status bawaan dalam empat kategori ([issues.mdx][is]):

  | Kategori | Status |
  |---|---|
  | `unstarted` | `backlog`, `todo` |
  | `started` | `in_progress`, `in_review`, `blocked` |
  | `done` | `done` |
  | `closed` | `cancelled` |

- "Members and agents can change statuses directly." Tidak ada aturan transisi yang menahan
  perpindahan ([issues.mdx][is]).
- `in_review` hanyalah status, artinya ada hasil yang menunggu diperiksa. `blocked` dipakai untuk
  pekerjaan yang tidak bisa lanjut karena alasan dari luar ([issues.mdx][is], [workflows.mdx][wf]).
- Admin bisa menambah status kustom (misalnya Code Review, QA, Rework). Kategorinya dipilih saat
  dibuat dan tidak bisa diubah ([issues.mdx][is]).
- Workflow per project bersifat opsional. Project tanpa workflow memakai Default: semua status
  tersedia dan tidak ada serah-terima otomatis. Workflow hanya mengatur urutan langkah, siapa yang
  menerima pekerjaan saat issue masuk ke sebuah langkah, dan rute "jika ditolak, kembalikan ke"
  ([workflows.mdx][wf]).
- Untuk squad, `done` diserahkan ke reviewer manusia atau integrasi (misalnya PR yang di-merge)
  ([squads.mdx][sq]).

## Teknologi

Backend Go dengan `chi`, `pgx/v5`, dan `gorilla/websocket` (`server/go.mod`). Ini mirip Palemo v2
(net/http, pgx, SSE).

## Pelajaran untuk Palemo

| Topik | Multica | Arti untuk Palemo |
|---|---|---|
| Perpindahan status | Bebas; tidak ada transisi yang ditahan. | Mendukung keputusan papan bebas (role-interests.md). |
| Review | Status `in_review` plus workflow opsional dengan rute kirim-balik. | Review sebagai status dan antrean, bukan kunci. "Kirim balik" sama dengan revisi yang kembali ke In progress. |
| Pekerjaan tertahan | Status `blocked`. | Pertimbangkan kolom atau penanda Blocked agar Staff bisa menandai pekerjaan yang tertahan, lalu lanjut ke pekerjaan lain. |
| Kategori status | Kolom kustom wajib punya kategori yang tetap. | Kolom kustom Palemo bisa diberi kategori, sehingga perhitungan progres KPI membaca kategori `done`, bukan nama kolom. |
| Pemisahan internal | Project privat dengan daftar anggota, bukan workspace terpisah. | Mendukung divisi tetap di dalam satu tenant. Konteks divisi ditampilkan, bukan dijadikan tembok tenant. |
| Pindah konteks | Berpindah workspace hanya mengubah tampilan. | Sejalan dengan usulan divisi aktif yang selalu tampil di bar atas, dengan data tetap satu. |

## Batasan

- Hanya dokumentasi yang dibaca; kode server untuk aturan status dan akses tidak diperiksa baris per
  baris.
- Fitur seperti project privat memerlukan paket Business di Multica Cloud. Ini tidak berpengaruh pada
  versi self-host.

[ws]: https://github.com/multica-ai/multica/blob/main/apps/docs/content/docs/workspaces.mdx
[mr]: https://github.com/multica-ai/multica/blob/main/apps/docs/content/docs/members-roles.mdx
[pr]: https://github.com/multica-ai/multica/blob/main/apps/docs/content/docs/projects.mdx
[is]: https://github.com/multica-ai/multica/blob/main/apps/docs/content/docs/issues.mdx
[wf]: https://github.com/multica-ai/multica/blob/main/apps/docs/content/docs/workflows.mdx
[sq]: https://github.com/multica-ai/multica/blob/main/apps/docs/content/docs/squads.mdx
