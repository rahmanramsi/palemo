SET LOCAL lock_timeout = '5s';

DROP INDEX audit_events_checklist_task_idx;

DROP TABLE checklist_items;

ALTER TABLE project_templates NO FORCE ROW LEVEL SECURITY;
ALTER TABLE project_templates DISABLE TRIGGER project_templates_set_updated_at;

UPDATE project_templates
SET structure_json = jsonb_set(structure_json, '{tasks}',
        (SELECT coalesce(jsonb_agg(e.t - 'checklist' ORDER BY e.i), '[]'::jsonb)
         FROM jsonb_array_elements(structure_json -> 'tasks') WITH ORDINALITY AS e (t, i)))
WHERE jsonb_typeof(structure_json -> 'tasks') = 'array'
  AND jsonb_path_exists(structure_json, '$.tasks[*].checklist');

ALTER TABLE project_templates ENABLE TRIGGER project_templates_set_updated_at;
ALTER TABLE project_templates FORCE ROW LEVEL SECURITY;
