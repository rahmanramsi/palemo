SET LOCAL lock_timeout = '5s';

ALTER TABLE work_pins DROP CONSTRAINT work_pins_item_type_check;
ALTER TABLE work_pins ADD CONSTRAINT work_pins_item_type_check CHECK (item_type IN ('task', 'project', 'knowledge'));
