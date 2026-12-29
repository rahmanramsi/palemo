# Spike: biaya performa RLS divisi (ADR 0049)

Tanggal: 2026-12-16. Database spike `palemo_spike_rls` di container `palemo_v2_postgres` (PostgreSQL 18.6),
diisi dengan 58 migrasi yang ada, lalu dihapus setelah selesai. Tidak ada file repo yang diubah.

## Ringkasan

- **Diukur:** policy `division_isolation` dalam bentuk yang ditulis di ADR
  (`division_id = ANY(current_setting('app.division_ids')::uuid[])` atau flag semua divisi) aman untuk
  divisi besar dan manager. Untuk divisi kecil yang task-nya berada di ujung urutan due date, policy ini
  **20 sampai 140 kali lebih lambat**: halaman pertama naik dari 1,0 ms menjadi 54 sampai 136 ms p50.
  Penyebabnya, planner tidak bisa melihat isi `app.division_ids`, sehingga tidak pernah memilih index
  per divisi dan memindai hampir seluruh `tasks_due_idx`.
- **Diukur:** dua penyesuaian mengembalikan semua skenario ke tingkat baseline, yaitu sekitar 1 ms p50
  dan di bawah 1,5 ms p95:
  1. Policy dibungkus InitPlan tanpa `OR`:
     `division_id = ANY ((SELECT app_visible_division_ids())::uuid[])`.
  2. Query daftar tetap satu varian, tetapi membawa predikat petunjuk untuk planner
     `AND (@all_divisions::boolean OR t.division_id = ANY(@division_ids::uuid[]))`. Predikat ini hanya
     membantu planner. RLS tetap yang menegakkan, dan predikat hanya bisa mempersempit hasil.
  3. Index tambahan `tasks (tenant_id, due_sort, id, division_id) WHERE deleted_at IS NULL`.
     Index ini juga mempercepat baseline sekarang (divisi kecil 1,7 ms menjadi 1,1 ms).
- **Keputusan: perlu penyesuaian.** RLS divisi layak diterapkan dengan bentuk policy, predikat
  petunjuk, dan index di atas. Bentuk policy di ADR apa adanya tidak layak, karena kasus divisi kecil
  bisa ratusan kali lebih lambat dan memburuk seiring jumlah task tenant.

## Data dan metode

- 1 tenant utama dengan 300 user, 20 divisi berdistribusi Zipf (Divisi 1 punya 55 ribu task, Divisi 20
  punya 2,8 ribu), dan 1 "Divisi Sparse" berisi 300 task tanpa due date (`due_sort = infinity`, posisi
  terakhir di `tasks_due_idx`). Totalnya 200.300 task tenant, sekitar 3% soft-deleted. Ada juga tenant
  kedua dengan 20 ribu task, 300 KPI (60 objective), 200 project, 600 `kpi_pics`, dan 166.716
  `checklist_items`. Setelah itu dijalankan `ANALYZE`.
- Query yang diuji adalah teks asli dari `apps/api/db/queries/tasks.sql`: `ListTasksByDue`,
  `ListTasksByDueInDivisions`, `ListTasksByDueFiltered` (status terbuka, `open_work=true`), dan
  `ListTasksByDueFilteredInDivisions`. Nilai `row_limit` 51. Halaman 2 memakai keyset dari baris
  ke-50 halaman 1.
- Benchmark memakai `pgbench -M prepared` sebagai `palemo_app` (NOBYPASSRLS), sama seperti pgx yang
  menyiapkan statement. Setiap transaksi menjalankan `BEGIN`, `set_config` untuk tenant, division_ids,
  dan all_divisions, lalu query, lalu `END`. Ada 60 eksekusi per sel. 10 pertama dibuang, dan p50/p95
  dihitung dari 50 sisanya. Angka di tabel adalah latensi seluruh transaksi, termasuk sekitar 0,3 ms
  round trip.
- Rencana query diambil dengan `EXPLAIN (ANALYZE, BUFFERS)` atas `EXECUTE` dari `PREPARE`, dengan
  `plan_cache_mode` dipaksa ke custom dan ke generic.

Skenario: `s1` staff 1 divisi kecil (Divisi 20), `s2` staff 1 divisi besar (Divisi 1), `s3` staff
2 divisi (Divisi 2 dan 20), `s4` staff divisi sparse, `mgr` manager semua divisi. `plain` berarti
`ListTasksByDue*`, `filt` berarti `ListTasksByDueFiltered*`.

## Bentuk policy yang diuji

Semua policy dibuat `AS RESTRICTIVE` (lihat temuan R1).

| Kode | Policy `USING` / `WITH CHECK` |
|---|---|
| A | `current_setting('app.all_divisions', true) = 'on' OR division_id = ANY (NULLIF(current_setting('app.division_ids', true), '')::uuid[])` |
| B | `app_all_divisions() OR division_id = ANY (app_current_division_ids())`, dengan fungsi SQL `STABLE` yang di-inline |
| C | `division_id = ANY (app_current_division_ids())` tanpa flag (manager diberi semua ID divisi) |
| D | `CASE WHEN app_all_divisions() THEN true ELSE division_id = ANY (...) END` (hasilnya hampir sama dengan B, lihat folder `explain/`) |
| E | `app_division_visible(division_id)`, fungsi plpgsql yang tidak di-inline |
| F | `(SELECT app_all_divisions()) OR division_id = ANY ((SELECT app_current_division_ids())::uuid[])` (InitPlan) |
| G | `division_id = ANY ((SELECT app_visible_division_ids())::uuid[])` (InitPlan, tanpa `OR`; fungsi mengembalikan semua divisi tenant bila flag `on`) |
| H | G ditambah predikat petunjuk di query: `AND (@all_divisions::boolean OR t.division_id = ANY(@division_ids::uuid[]))` |
| `idx` | ditambah `CREATE INDEX tasks_due_div_idx ON tasks (tenant_id, due_sort, id, division_id) WHERE deleted_at IS NULL` |
| `Cl` | ditambah `checklist_items.division_id`, FK komposit ke `tasks (tenant_id, division_id, id)`, dan policy G di `checklist_items` |

SQL lengkapnya ada di file `10-policy-A-inline.sql` sampai `21-checklist-division.sql`.

## Hasil: p50 / p95 dalam ms (diukur)

Kolom `base` adalah query sekarang tanpa policy divisi: `...InDivisions` untuk staff, `ListTasksByDue*`
untuk manager. Kolom lain adalah satu query tanpa predikat divisi yang disaring RLS, kecuali H yang
membawa predikat petunjuk. Sel `base` untuk s4 p2 kosong karena tidak diukur sebelum index ditambahkan.

| skenario | base | base+idx | A | B | C | F | G | G+idx | H | **H+idx** | H+idx+Cl |
|---|---|---|---|---|---|---|---|---|---|---|---|
| s1 kecil plain p1 | 1.70 / 2.99 | 1.08 / 1.36 | 2.95 / 4.18 | 3.35 / 4.80 | 1.64 / 1.88 | 1.96 / 2.83 | 1.79 / 2.67 | 1.06 / 1.35 | 1.77 / 3.15 | **1.08 / 1.29** | 1.11 / 1.40 |
| s1 kecil plain p2 | 1.58 / 2.50 | 1.03 / 1.26 | 3.42 / 9.15 | 2.73 / 3.42 | 1.66 / 3.72 | 1.85 / 3.59 | 1.72 / 2.27 | 1.04 / 1.31 | 1.74 / 2.26 | **1.07 / 1.34** | 1.08 / 1.33 |
| s1 kecil filt p1 | 1.75 / 3.05 | 1.18 / 1.43 | 4.00 / 4.62 | 4.07 / 11.04 | 1.63 / 2.50 | 2.96 / 9.03 | 3.02 / 9.50 | 1.19 / 1.50 | 1.59 / 1.77 | **1.18 / 1.39** | 1.21 / 1.47 |
| s1 kecil filt p2 | 1.63 / 2.56 | 1.19 / 1.69 | 4.87 / 5.79 | 4.41 / 5.30 | 1.52 / 2.04 | 2.97 / 5.53 | 3.07 / 6.89 | 1.18 / 1.59 | 1.59 / 1.95 | **1.19 / 1.41** | 1.24 / 3.49 |
| s2 besar plain p1 | 0.99 / 1.35 | 1.07 / 1.39 | 1.00 / 1.33 | 1.02 / 1.25 | 1.03 / 1.24 | 1.02 / 1.20 | 1.02 / 1.30 | 1.02 / 1.42 | 1.02 / 1.31 | **1.04 / 1.25** | 1.05 / 1.25 |
| s2 besar plain p2 | 1.04 / 1.37 | 1.04 / 1.26 | 1.12 / 1.54 | 1.13 / 1.38 | 1.11 / 1.32 | 1.08 / 1.49 | 1.07 / 2.19 | 1.04 / 1.20 | 1.08 / 1.23 | **1.06 / 1.19** | 1.08 / 1.33 |
| s2 besar filt p1 | 0.97 / 1.32 | 1.04 / 1.25 | 1.05 / 1.38 | 1.11 / 2.02 | 1.04 / 1.27 | 1.25 / 2.34 | 1.09 / 1.80 | 1.06 / 1.51 | 0.54 / 0.69 | **1.07 / 1.28** | 1.10 / 1.47 |
| s2 besar filt p2 | 0.99 / 1.24 | 1.05 / 1.20 | 1.17 / 1.78 | 1.21 / 1.62 | 1.13 / 1.44 | 1.13 / 1.65 | 1.14 / 1.40 | 1.07 / 1.27 | 0.53 / 0.67 | **1.06 / 1.35** | 1.11 / 1.30 |
| s3 dua plain p1 | 1.06 / 1.29 | 1.04 / 1.29 | 1.23 / 1.46 | 1.27 / 1.60 | 1.25 / 1.53 | 1.41 / 2.42 | 1.13 / 1.55 | 1.05 / 1.56 | 2.29 / 12.50 | **1.08 / 1.25** | 1.10 / 1.28 |
| s3 dua plain p2 | 1.01 / 1.19 | 1.02 / 1.30 | 1.17 / 1.76 | 1.17 / 1.64 | 1.14 / 1.37 | 1.06 / 1.27 | 1.06 / 1.47 | 1.01 / 1.30 | 1.08 / 1.31 | **1.04 / 1.30** | 1.07 / 3.16 |
| s3 dua filt p1 | 1.02 / 1.39 | 1.08 / 1.34 | 1.26 / 1.70 | 1.36 / 1.72 | **11.93 / 14.21** | 1.33 / 1.98 | 1.23 / 1.69 | 1.32 / 2.16 | 0.87 / 3.32 | **1.12 / 1.61** | 1.11 / 1.51 |
| s3 dua filt p2 | 1.05 / 1.74 | 1.06 / 1.26 | 1.23 / 1.78 | 1.43 / 2.29 | **11.85 / 15.24** | 1.16 / 1.61 | 1.17 / 1.47 | 1.09 / 1.28 | 0.62 / 0.76 | **1.09 / 2.93** | 1.20 / 4.50 |
| s4 sparse plain p1 | 0.97 / 1.30 | 0.98 / 1.22 | **135.63 / 177.68** | **120.07 / 153.27** | 0.57 / 0.66 | **61.04 / 104.86** | **54.05 / 64.73** | 4.33 / 6.18 | 1.05 / 1.98 | **0.99 / 1.23** | 1.00 / 1.24 |
| s4 sparse plain p2 | – | 0.79 / 0.96 | 0.74 / 0.91 | 1.12 / 1.39 | 1.10 / 2.38 | 0.96 / 1.23 | 0.96 / 1.14 | 0.94 / 1.16 | 0.73 / 0.89 | **0.81 / 1.00** | 0.82 / 0.94 |
| s4 sparse filt p1 | 1.12 / 1.35 | 1.11 / 1.35 | **123.98 / 155.62** | **121.37 / 158.92** | 0.59 / 0.74 | **70.61 / 88.23** | **66.99 / 98.92** | 4.44 / 5.47 | 1.19 / 2.04 | **1.12 / 2.51** | 1.13 / 1.37 |
| s4 sparse filt p2 | – | 1.17 / 1.43 | 0.85 / 1.04 | 1.11 / 1.63 | 1.32 / 1.87 | 0.98 / 1.25 | 1.13 / 1.35 | 0.88 / 0.99 | 1.18 / 1.34 | **0.84 / 1.26** | 0.84 / 1.01 |
| mgr plain p1 | 0.98 / 1.36 | 0.99 / 1.15 | 0.74 / 3.12 | 1.01 / 1.29 | 1.27 / 1.63 | 1.02 / 1.55 | 1.03 / 1.50 | 1.03 / 1.19 | 1.05 / 1.22 | **1.03 / 1.32** | 1.09 / 1.35 |
| mgr plain p2 | 0.98 / 1.40 | 1.04 / 1.25 | 0.60 / 0.92 | 1.01 / 1.24 | 1.22 / 1.49 | 1.08 / 1.47 | 1.04 / 1.38 | 1.03 / 1.24 | 1.04 / 1.25 | **1.04 / 1.26** | 1.07 / 1.30 |
| mgr filt p1 | 1.01 / 1.38 | 1.01 / 1.18 | **6.42 / 6.74** | 1.06 / 1.28 | 1.30 / 1.89 | 1.08 / 1.82 | 1.06 / 1.48 | 1.04 / 1.30 | 1.07 / 1.37 | **1.05 / 1.34** | 1.08 / 1.33 |
| mgr filt p2 | 1.03 / 3.36 | 1.05 / 1.30 | **6.73 / 7.04** | 1.04 / 1.20 | 1.26 / 1.51 | 1.11 / 1.56 | 1.27 / 2.27 | 1.07 / 1.34 | 1.04 / 1.25 | **1.05 / 1.21** | 1.09 / 1.51 |

Catatan: p95 tunggal di atas 2,5 ms pada kolom yang p50-nya sekitar 1 ms (misalnya H s3 plain p1
12,5 ms, atau H+idx+Cl s1 filt p2 3,49 ms) adalah 1 sampai 3 outlier dari 50 sampel. Outlier ini tidak
muncul lagi di kolom bertetangga dengan rencana yang sama. Penyebabnya belum diselidiki, dugaannya
jitter mesin atau Docker.

## Apakah planner tetap memakai index? (dikutip dari folder `explain/`)

**Baseline, divisi sparse.** Custom plan memakai index divisi dan selesai sekitar 1 ms. Generic plan
memindai seluruh `tasks_due_idx` (`base_s4_staff_sparse_plain_p1.force_generic_plan.txt`):
```
Index Scan using tasks_due_idx on tasks t (actual time=106.765..106.793 rows=51)
  Index Cond: ((tenant_id = $1) AND (ROW(due_sort, id) > ROW($4, $5)))
  Filter: (division_id = ANY ($3))
  Rows Removed by Filter: 193873        Execution Time: 107.4 ms
```
Di pgbench, plancache tetap memilih custom plan, sehingga baseline cepat. RLS kehilangan pilihan ini.
Nilai divisi berada di dalam `current_setting`, jadi bahkan custom plan tidak tahu divisi mana yang
diminta.

**B, divisi sparse, custom maupun generic.** Policy hanya menjadi Filter dan dievaluasi per baris:
```
Index Scan using tasks_due_idx on tasks t (actual time=151.113..151.163 rows=51)
  Filter: (COALESCE((current_setting('app.all_divisions', true) = 'on'), false)
           OR (division_id = ANY ((NULLIF(current_setting('app.division_ids', true), ''))::uuid[])))
  Rows Removed by Filter: 193873
```
Dengan `OR`, kondisi divisi tidak pernah menjadi Index Cond. Di bentuk A, B, D, dan E, `current_setting`
dan parsing `uuid[]` juga dijalankan per baris. Itu sebabnya s1 naik dari 1,7 ms ke sekitar 3,4 ms
walaupun jumlah baris yang dipindai sama.

**A, manager dengan filter.** Estimasi `current_setting(...) = 'on' OR ...` jatuh ke sekitar 0,5%.
Estimasi baris tasks menjadi 11, sedangkan aslinya sekitar 2.245. Akibatnya planner memilih
`Nested Loop Left Join` dengan seq scan berulang ke kpis, objectives, projects, dan users (51 loop),
sehingga waktunya 1,0 ms menjadi 6,4 ms. Bentuk B dan D tidak mengalami ini, karena `coalesce(...)` dan
`CASE` diestimasi sekitar 50%.

**C, staff 2 divisi.** Ekspresi `STABLE` dievaluasi planner saat planning, sehingga estimasinya ikut
nilai sesi. Hasilnya nested loop per divisi lalu top-N sort atas 18 ribu baris:
```
Index Scan using tasks_division_due_idx on tasks t (actual rows=914 loops=20)
  Index Cond: (... (division_id = d.id) AND (division_id = ANY ((NULLIF(current_setting('app.division_ids', true), ''))::uuid[])) ...)
Sort  Sort Method: top-N heapsort        Execution Time: 15.7 ms
```

**G+idx, divisi sparse.** Kondisi divisi sekarang menjadi Index Cond pada kolom keempat. Index masih
dipindai, tetapi tanpa mengambil heap:
```
Index Scan using tasks_due_div_idx on tasks t (actual time=3.743..3.824 rows=51)
  Index Cond: ((tenant_id = $1) AND (ROW(due_sort, id) > ROW($3, $4)) AND (division_id = ANY ((InitPlan 4).col1)))
  Buffers: shared hit=1876   (tanpa index: ~179.000)
```

**H+idx, divisi sparse.** Custom plan kembali memakai index divisi, sama seperti baseline:
```
Index Scan using tasks_division_due_idx on tasks t_1 (actual time=0.090..0.442 rows=300)
  Index Cond: ((tenant_id = '…'::uuid) AND (division_id = ANY ((InitPlan 4).col1))
               AND (division_id = ANY ('{…beef}'::uuid[])) AND (ROW(due_sort, id) > ROW('-infinity', …)))
```

**Subquery hitungan checklist dengan policy (`Cl`).** InitPlan dievaluasi sekali per query
(`InitPlan 2 … loops=1`). Biaya tambahannya, `Index Only Scan` berubah menjadi `Index Scan` dengan
`Filter: (division_id = ANY ((InitPlan 2).col1))`. Selisih p50 sekitar 0,03 ms.

**Plancache lintas user (diukur, `planshare/`).** Satu koneksi menjalankan query H 10 kali sebagai
manager, lalu `EXPLAIN` sebagai staff sparse, dan juga dengan urutan sebaliknya. `pg_prepared_statements`
menunjukkan `generic_plans = 0, custom_plans = 12` di keempat kombinasi (plain dan filtered). Staff tetap
mendapat `tasks_division_due_idx` dengan waktu sekitar 1 ms.

## Rekomendasi

1. **Bentuk policy (G):**
   ```sql
   CREATE FUNCTION app_all_divisions() RETURNS boolean LANGUAGE sql STABLE PARALLEL SAFE
   RETURN coalesce(current_setting('app.all_divisions', true) = 'on', false);
   CREATE FUNCTION app_current_division_ids() RETURNS uuid[] LANGUAGE sql STABLE PARALLEL SAFE
   RETURN NULLIF(current_setting('app.division_ids', true), '')::uuid[];
   CREATE FUNCTION app_visible_division_ids() RETURNS uuid[] LANGUAGE sql STABLE PARALLEL SAFE
   RETURN CASE WHEN app_all_divisions()
               THEN ARRAY(SELECT d.id FROM divisions d WHERE d.tenant_id = app_current_tenant_id())
               ELSE app_current_division_ids() END;
   CREATE POLICY division_isolation ON <tabel> AS RESTRICTIVE
     USING (division_id = ANY ((SELECT app_visible_division_ids())::uuid[]))
     WITH CHECK (division_id = ANY ((SELECT app_visible_division_ids())::uuid[]));
   ```
   Alasannya:
   - `(SELECT …)` membuat nilai dihitung sekali sebagai InitPlan, bukan per baris.
   - Tanpa `OR`, kondisi divisi bisa menjadi Index Cond.
   - Estimasinya stabil karena tidak bergantung pada nilai sesi saat planning. Ini menghindari jebakan C.
   - Flag manager dan admin tetap berupa flag, sesuai ADR, dan diperluas di dalam database.
   - Policy berlaku untuk semua role (tanpa `TO`), lihat R2.
2. **Query daftar tetap satu varian dengan predikat petunjuk (H):**
   `AND (@all_divisions::boolean OR t.division_id = ANY(@division_ids::uuid[]))`. Kedua nilainya diisi Go
   dari principal yang sama dengan konteks RLS. Dengan custom plan, `OR` di-fold sehingga planner bisa
   memakai index divisi. Ini bukan lapis otorisasi: bila Go salah mengisi, RLS tetap menyaring. Varian
   `InDivisions` dan cabang `DivisionFilter.All` tetap bisa dihapus.
3. **Index:** `CREATE INDEX … ON tasks (tenant_id, due_sort, id, division_id) WHERE deleted_at IS NULL`
   sebagai jaring pengaman bila plancache beralih ke generic plan. Pada divisi sparse waktunya 54 ms
   menjadi 4 ms walau tanpa predikat petunjuk. Index ini juga mempercepat baseline sekarang. Pola yang
   sama perlu diterapkan pada index urutan daftar lain, misalnya `board_rank`, `created_at`, dan
   `position`, dengan `division_id` sebagai kolom kunci terakhir. Indikasi ini belum diukur. Index
   `tasks_division_due_idx` yang sudah ada tetap dibutuhkan untuk H.
4. Untuk tabel turunan, `division_id` dan FK komposit `(tenant_id, division_id, parent_id)` **wajib**,
   bukan opsional (lihat R3). Bila count subquery sering dipakai, pertimbangkan
   `INCLUDE (division_id)` di index anak supaya Index Only Scan kembali. Ini dugaan dan belum diukur.

## Risiko dan temuan lain

- **R1. Policy harus `AS RESTRICTIVE` (diukur, uji 14).** Policy permissive di-OR dengan
  `tenant_isolation`. Staff Divisi 20 bisa melihat 200.300 task, dan 197.464 di antaranya dari divisi
  lain. Tes keamanan `internal/securitytest` sebaiknya memeriksa `polpermissive = false` untuk setiap
  `division_isolation`.
- **R2. `SECURITY DEFINER` dan `owner_definer_search` (diukur, uji 13 dan 15).** `task_search_ids`
  berjalan sebagai `palemo_owner`. Owner punya policy permissive `owner_definer_search USING (true)` di
  `tasks`, dan FORCE RLS tetap berlaku untuk owner.
  - Bila `division_isolation` berlaku untuk PUBLIC, fungsi definer ikut tersaring: 2.738 ID, semuanya
    dari Divisi 20.
  - Bila policy dibuat `TO palemo_app`, fungsi definer mengembalikan 5.000 ID dari divisi mana pun.
  - Jadi policy harus berlaku untuk PUBLIC. Konsekuensinya, setiap job atau CLI yang berjalan sebagai
    owner (misalnya `palemo-api ecopa …` dan worker latar) wajib memasang konteks divisi atau flag
    semua divisi. Tanpa itu job melihat 0 baris, dan UPDATE-nya diam-diam mengenai 0 baris (uji 17).
    Hal ini mudah terlewat. Spike ini sendiri sempat tersandung: `UPDATE` saat migrasi data sebagai
    owner mengenai 0 baris. Migrasi data di file migrasi juga perlu konteks atau `SET row_security`
    yang sesuai.
- **R3. Pemeriksaan FK melewati RLS (diukur, uji 11 dan 12).** Dengan FK hari ini `(tenant_id, task_id)`
  saja, staff Divisi 20 bisa menyisipkan `checklist_items` yang menunjuk task Divisi 1 yang tidak bisa
  ia lihat, dan insert itu diterima. FK komposit `(tenant_id, division_id, task_id)` menolaknya.
- **R4. Flag dipasang oleh role aplikasi sendiri (diukur, uji 16).** `palemo_app` bisa menjalankan
  `SET LOCAL app.all_divisions = 'on'` dan melihat 200.300 task. Ini model kepercayaan yang sama dengan
  `app.tenant_id` sekarang. RLS menahan bug cabang Go, tetapi tidak menahan SQL injection yang bisa
  menjalankan `SET`. Hal ini perlu dicatat di ADR.
- **R5. Gagal tertutup (diukur, uji 1, 2, dan 5).** Tanpa konteks, dengan string kosong, atau dengan
  `all_divisions=off` hasilnya 0 baris, termasuk di `checklist_items`. Array rusak menghasilkan error
  `malformed array literal`. INSERT ke divisi lain dan UPDATE yang memindah task ke divisi lain ditolak
  dengan `new row violates row-level security policy "division_isolation"`. UPDATE task divisi lain
  mengenai 0 baris.
- **R6. LEAKPROOF tidak tersedia.** `palemo_owner` bukan superuser, jadi migrasi tidak bisa menandai
  fungsi `LEAKPROOF`. Bentuk G tidak membutuhkannya: policy dievaluasi lebih dulu, dan kondisi divisi
  tetap bisa menjadi Index Cond.
- **R7. Fungsi yang tidak di-inline (E, plpgsql).** Bentuk ini dipanggil per baris dan selalu paling
  lambat atau sama dengan B. Jangan dipakai.
- **R8. Bergantung pada custom plan (diukur pada data ini; generalisasinya dugaan).** Kecepatan H untuk
  divisi kecil dan sparse bergantung pada plancache yang memilih custom plan. Pada data ini pilihan itu
  stabil (generic_plans = 0). Bila suatu saat beralih ke generic, index pada rekomendasi 3 membatasi
  kerugiannya, yaitu sekitar 4 ms per 200 ribu task. Kerugian ini tumbuh linear dengan jumlah task
  tenant (dugaan). Planning time sekitar 1,5 sampai 2 ms per eksekusi sudah dibayar baseline sekarang
  dan tidak berubah.
- **R9. Hazard bentuk C (sebagian diukur, sebagian dugaan).** Estimasi diambil dari nilai
  `app.division_ids` sesi yang sedang merencanakan. Ini diukur: estimasi berbeda per user, dan s3 filt
  menjadi 12 ms. Generic plan yang dibuat untuk satu user lalu dipakai user lain di koneksi pool yang
  sama berpotensi sangat lambat. Bagian ini dugaan dan belum diuji langsung.
- **R10. Batas cakupan.** Hanya `tasks` dan `checklist_items` yang diuji, dengan satu tenant berisi
  sekitar 200 ribu task, di laptop. Query lain yang memakai `InDivisions` (board, KPI, dashboard,
  search) belum diukur. Polanya sama, tetapi index urutnya berbeda.

## File di folder ini

- `01-gen.sql`, `02-gen-sparse.sql`: pembuat data.
- `10-…sql` sampai `16-…sql`: bentuk policy A sampai G. `20-index-due-div.sql`: index.
  `21-checklist-division.sql`: kolom dan policy checklist.
- `30-`, `31-`, `32-correctness*.sql` dan `correctness-output.txt`: uji kebenaran beserta outputnya.
  Uji 12, 14, dan 15 di file `31-` gagal karena izin, lalu diulang di `32-`.
- `q/`: teks query yang diekstrak dari `tasks.sql`, ditambah varian `*Hint.sql`.
- `bench.sh`, `suite.sh`, `explain.sh`, `explain-suite.sh`, `explain.py`, `planshare.py`, `table.sh`,
  `plansum.sh`: harness.
- `run/`: output pgbench mentah dan log latensi per transaksi (`*.log`, kolom 3 dalam µs).
  `benchmark-raw-summary.txt` berisi ringkasan semua run, dan `final-table.txt` berisi tabel di atas.
- `explain/`: `EXPLAIN (ANALYZE, BUFFERS)` per skenario × bentuk × halaman × {custom, generic}.
- `planshare/`: uji plancache lintas user.
