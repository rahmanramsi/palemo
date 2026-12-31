INSERT INTO users (id, tenant_id, email, display_name, tenant_role, platform_admin)
VALUES
    ('0193f0d2-7a3c-7000-8000-00000000e001', '0193f0d2-7a3c-7000-8000-00000000d000', 'platform-owner@palemo.test', 'Platform Owner', 'admin', true),
    ('0193f0d2-7a3c-7000-8000-00000000e002', '0193f0d2-7a3c-7000-8000-00000000d000', 'w2sup-coordsmoke-1796962515@palemo.test', 'W2 Smoke Sup', NULL, false),
    ('0193f0d2-7a3c-7000-8000-00000000e003', '0193f0d2-7a3c-7000-8000-00000000d000', 'w2staff-coordsmoke-1796962515@palemo.test', 'W2 Smoke Staff', NULL, false),
    ('0193f0d2-7a3c-7000-8000-00000000e004', '0193f0d2-7a3c-7000-8000-00000000d000', 'uxf.ar@sub.domain.example', 'uxf عبد الرحمن بن محمد 👩🏽‍💻', NULL, false),
    ('0193f0d2-7a3c-7000-8000-00000000e005', '0193f0d2-7a3c-7000-8000-00000000d000', 'e2eb.staff2@palemo.test', 'E2EB Staff Two', NULL, false)
ON CONFLICT DO NOTHING;

UPDATE users SET locale = 'id'
WHERE tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000' AND id = '0193f0d2-7a3c-7000-8000-00000000d001' AND locale <> 'id';

INSERT INTO divisions (id, tenant_id, name, task_prefix)
VALUES
    ('0193f0d2-7a3c-7000-8000-00000000e101', '0193f0d2-7a3c-7000-8000-00000000d000', 'Business Development', 'BUS'),
    ('0193f0d2-7a3c-7000-8000-00000000e102', '0193f0d2-7a3c-7000-8000-00000000d000', 'E2EB Division Two', 'EEB')
ON CONFLICT DO NOTHING;

INSERT INTO division_members (tenant_id, division_id, user_id, role, created_by)
VALUES
    ('0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000d101', '0193f0d2-7a3c-7000-8000-00000000e002', 'supervisor', '0193f0d2-7a3c-7000-8000-00000000d001'),
    ('0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000d101', '0193f0d2-7a3c-7000-8000-00000000e003', 'staff', '0193f0d2-7a3c-7000-8000-00000000d001'),
    ('0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000d101', '0193f0d2-7a3c-7000-8000-00000000e004', 'staff', '0193f0d2-7a3c-7000-8000-00000000d001'),
    ('0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000e102', '0193f0d2-7a3c-7000-8000-00000000e005', 'staff', '0193f0d2-7a3c-7000-8000-00000000d001')
ON CONFLICT DO NOTHING;

INSERT INTO teams (id, tenant_id, division_id, name)
VALUES ('0193f0d2-7a3c-7000-8000-00000000e201', '0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000e102', 'E2EB Team Two')
ON CONFLICT DO NOTHING;

INSERT INTO team_members (tenant_id, team_id, user_id, division_id)
VALUES ('0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000e201', '0193f0d2-7a3c-7000-8000-00000000e005', '0193f0d2-7a3c-7000-8000-00000000e102')
ON CONFLICT DO NOTHING;

UPDATE divisions SET archived_at = now()
WHERE tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000' AND id = '0193f0d2-7a3c-7000-8000-00000000e102' AND archived_at IS NULL;

UPDATE divisions SET vision = 'Operasional yang tepat waktu, aman, dan dapat diandalkan', version = version + 1
WHERE tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000' AND id = '0193f0d2-7a3c-7000-8000-00000000d101' AND vision IS NULL;

UPDATE division_missions SET position = 3
WHERE tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000' AND id = '0193f0d2-7a3c-7000-8000-00000000d301'
  AND NOT EXISTS (SELECT 1 FROM division_missions m WHERE m.id = '0193f0d2-7a3c-7000-8000-00000000e301');

INSERT INTO division_missions (id, tenant_id, division_id, position, text)
VALUES
    ('0193f0d2-7a3c-7000-8000-00000000e301', '0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000d101', 1, 'Keselamatan kerja: Menjaga lingkungan kerja yang aman'),
    ('0193f0d2-7a3c-7000-8000-00000000e302', '0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000d101', 2, 'Tim yang tumbuh: Mengembangkan kemampuan setiap anggota'),
    ('0193f0d2-7a3c-7000-8000-00000000e303', '0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000e101', 1, 'Pertumbuhan: Membuka peluang baru secara terukur')
ON CONFLICT DO NOTHING;

INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id)
SELECT o.id::uuid, '0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000e101',
       extract(year FROM now() AT TIME ZONE t.timezone)::int + o.years_ahead, o.name,
       '0193f0d2-7a3c-7000-8000-00000000d001', '0193f0d2-7a3c-7000-8000-00000000e303'
FROM tenants t
CROSS JOIN (VALUES
    ('0193f0d2-7a3c-7000-8000-00000000e311', 0, 'Menambah mitra baru'),
    ('0193f0d2-7a3c-7000-8000-00000000e312', 1, 'Memperluas jaringan mitra'),
    ('0193f0d2-7a3c-7000-8000-00000000e313', 1, 'Mempercepat tindak lanjut peluang')
) AS o (id, years_ahead, name)
WHERE t.id = '0193f0d2-7a3c-7000-8000-00000000d000'
ON CONFLICT DO NOTHING;

INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, unit, baseline, target, direction, weight, pic_id, created_by, position, frequency, aggregation)
SELECT k.id::uuid, o.tenant_id, o.division_id, o.id, k.name, k.unit, k.baseline, k.target, 'higher_is_better', 100,
       '0193f0d2-7a3c-7000-8000-00000000d003', '0193f0d2-7a3c-7000-8000-00000000d001', 0, 'monthly', k.aggregation
FROM (VALUES
    ('0193f0d2-7a3c-7000-8000-00000000e321', '0193f0d2-7a3c-7000-8000-00000000e311', 'Mitra baru', 'mitra', 0, 12, 'sum'),
    ('0193f0d2-7a3c-7000-8000-00000000e322', '0193f0d2-7a3c-7000-8000-00000000e312', 'Mitra aktif', 'mitra', 0, 24, 'sum'),
    ('0193f0d2-7a3c-7000-8000-00000000e323', '0193f0d2-7a3c-7000-8000-00000000e313', 'Peluang ditindaklanjuti tepat waktu', '%', 60, 90, 'average')
) AS k (id, objective_id, name, unit, baseline, target, aggregation)
JOIN objectives o ON o.tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000' AND o.id = k.objective_id::uuid
ON CONFLICT DO NOTHING;

INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, created_by, updated_by)
SELECT k.tenant_id, k.id,
       date_trunc(CASE k.frequency WHEN 'monthly' THEN 'month' ELSE 'quarter' END, now() AT TIME ZONE t.timezone)::date,
       c.value, k.pic_id, k.pic_id
FROM (VALUES
    ('0193f0d2-7a3c-7000-8000-00000000d321', 88),
    ('0193f0d2-7a3c-7000-8000-00000000d322', 4.2),
    ('0193f0d2-7a3c-7000-8000-00000000d323', 9),
    ('0193f0d2-7a3c-7000-8000-00000000e321', 1)
) AS c (kpi_id, value)
JOIN kpis k ON k.tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000' AND k.id = c.kpi_id::uuid
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
JOIN tenants t ON t.id = k.tenant_id
WHERE o.year = extract(year FROM now() AT TIME ZONE t.timezone)::int
  AND NOT EXISTS (SELECT 1 FROM kpi_checkins e WHERE e.tenant_id = k.tenant_id AND e.kpi_id = k.id)
ON CONFLICT DO NOTHING;

INSERT INTO tasks (id, tenant_id, division_id, number, title, description, assignee_id, status, priority, due_date, created_by, created_at, review_required)
SELECT ('0193f0d2-7a3c-7000-8000-00000000e4' || lpad(s.n::text, 2, '0'))::uuid, t.id, '0193f0d2-7a3c-7000-8000-00000000d101', s.n, s.title,
       s.title || ' untuk tim Operations', s.assignee::uuid, s.status, s.priority,
       (now() AT TIME ZONE t.timezone)::date + s.due_in_days, '0193f0d2-7a3c-7000-8000-00000000d003',
       now() - interval '40 days', s.status = 'review'
FROM tenants t
CROSS JOIN (VALUES
    (1, 'Rekap absensi lapangan', '0193f0d2-7a3c-7000-8000-00000000d004', 'review', 'normal', 5),
    (2, 'Ringkasan inspeksi gudang', '0193f0d2-7a3c-7000-8000-00000000d004', 'review', 'high', 6),
    (3, 'Daftar perbaikan peralatan', '0193f0d2-7a3c-7000-8000-00000000d004', 'review', 'normal', 7),
    (4, 'Jadwal piket bulanan', '0193f0d2-7a3c-7000-8000-00000000d004', 'review', 'normal', 8),
    (5, 'Laporan stok suku cadang', '0193f0d2-7a3c-7000-8000-00000000d004', 'review', 'normal', 9),
    (6, 'Catatan rapat keselamatan', '0193f0d2-7a3c-7000-8000-00000000d004', 'review', 'low', 10),
    (7, 'Draf panduan serah terima', '0193f0d2-7a3c-7000-8000-00000000d004', 'review', 'normal', 11),
    (8, 'Evaluasi vendor kebersihan', '0193f0d2-7a3c-7000-8000-00000000d004', 'review', 'normal', 12),
    (9, 'Perbarui daftar kontak darurat', '0193f0d2-7a3c-7000-8000-00000000d004', 'todo', 'high', -3),
    (10, 'Arsipkan formulir lama', '0193f0d2-7a3c-7000-8000-00000000d004', 'in_progress', 'normal', -6),
    (11, 'Periksa alat pemadam', '0193f0d2-7a3c-7000-8000-00000000e003', 'todo', 'urgent', -9),
    (12, 'Susun jadwal perawatan', '0193f0d2-7a3c-7000-8000-00000000d004', 'todo', 'normal', 2),
    (13, 'Tinjau prosedur kunjungan', '0193f0d2-7a3c-7000-8000-00000000d003', 'todo', 'normal', 4)
) AS s (n, title, assignee, status, priority, due_in_days)
WHERE t.id = '0193f0d2-7a3c-7000-8000-00000000d000'
ON CONFLICT DO NOTHING;

UPDATE divisions d SET task_counter = greatest(d.task_counter, (SELECT max(k.number) FROM tasks k WHERE k.tenant_id = d.tenant_id AND k.division_id = d.id))
WHERE d.tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000' AND d.id = '0193f0d2-7a3c-7000-8000-00000000d101';

INSERT INTO reviews (id, tenant_id, task_id, submission_no, assignee_id, submitted_by, submitted_at, reviewer_pool, submit_notes, division_id)
SELECT ('0193f0d2-7a3c-7000-8000-00000000e5' || lpad(k.number::text, 2, '0'))::uuid, k.tenant_id, k.id, 1, k.assignee_id, k.assignee_id,
       now() - interval '30 days' + k.number * interval '1 day', 'supervisors', 'Siap ditinjau', k.division_id
FROM tasks k
WHERE k.tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000'
  AND k.id BETWEEN '0193f0d2-7a3c-7000-8000-00000000e401' AND '0193f0d2-7a3c-7000-8000-00000000e408'
  AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.tenant_id = k.tenant_id AND r.task_id = k.id)
ON CONFLICT DO NOTHING;

INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, source_id, actor_id, created_at, division_id)
SELECT r.tenant_id, '0193f0d2-7a3c-7000-8000-00000000d003', 'review_requested', r.task_id, r.id, r.submitted_by, r.submitted_at, r.division_id
FROM reviews r
WHERE r.tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000'
  AND r.id BETWEEN '0193f0d2-7a3c-7000-8000-00000000e501' AND '0193f0d2-7a3c-7000-8000-00000000e508'
ON CONFLICT DO NOTHING;

INSERT INTO audit_events (id, tenant_id, actor_id, action, entity_type, entity_id, request_id, before, after, created_at)
SELECT '0193f0d2-7a3c-7000-8000-00000000e601', d.tenant_id, '0193f0d2-7a3c-7000-8000-00000000d001', 'division.update', 'division', d.id, 'journeyseed',
       jsonb_build_object('name', d.name, 'task_prefix', d.task_prefix, 'version', d.version - 1),
       jsonb_build_object('name', d.name, 'task_prefix', d.task_prefix, 'version', d.version, 'vision', d.vision),
       now() - interval '1 day'
FROM divisions d
WHERE d.tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000' AND d.id = '0193f0d2-7a3c-7000-8000-00000000d101'
ON CONFLICT DO NOTHING;

INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, status, published_at)
VALUES ('0193f0d2-7a3c-7000-8000-00000000e701', '0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000d101',
        '0193f0d2-7a3c-7000-8000-00000000d002', 'note', 'E2EB Manager shared note', 'published', now())
ON CONFLICT DO NOTHING;

INSERT INTO knowledge_shares (id, tenant_id, item_id, team_id)
VALUES ('0193f0d2-7a3c-7000-8000-00000000e702', '0193f0d2-7a3c-7000-8000-00000000d000', '0193f0d2-7a3c-7000-8000-00000000e701', '0193f0d2-7a3c-7000-8000-00000000e201')
ON CONFLICT DO NOTHING;

UPDATE users SET active_division_id = '0193f0d2-7a3c-7000-8000-00000000d101'
WHERE tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000' AND active_division_id IS NULL
  AND id IN ('0193f0d2-7a3c-7000-8000-00000000d001', '0193f0d2-7a3c-7000-8000-00000000d002', '0193f0d2-7a3c-7000-8000-00000000d003',
             '0193f0d2-7a3c-7000-8000-00000000d004', '0193f0d2-7a3c-7000-8000-00000000e002', '0193f0d2-7a3c-7000-8000-00000000e003',
             '0193f0d2-7a3c-7000-8000-00000000e004');
