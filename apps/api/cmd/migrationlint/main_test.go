package main

import (
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

const (
	timeout  = "SET LOCAL lock_timeout = '5s';\n"
	goodFile = timeout + `CREATE TABLE notes (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    tenant_id uuid NOT NULL REFERENCES tenants (id),
    body text NOT NULL,
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, id) REFERENCES tasks (tenant_id, id) ON DELETE CASCADE
);
UPDATE notes SET body = '';
DELETE FROM notes;
CREATE INDEX notes_body_idx ON notes (tenant_id, body);
ALTER TABLE notes ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON notes USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());
GRANT SELECT, INSERT, UPDATE (body), DELETE ON notes TO palemo_app;
CREATE FUNCTION notes_count() RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
BEGIN ATOMIC
    SELECT CASE WHEN count(*) > 0 THEN count(*) ELSE 0 END FROM public.notes;
END;
REVOKE ALL ON FUNCTION notes_count() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION notes_count() TO palemo_app;
CREATE FUNCTION notes_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'drop table notes; truncate notes';
END;
$$;
REVOKE ALL ON FUNCTION notes_guard() FROM PUBLIC;
ALTER TABLE tasks ADD COLUMN note_id uuid, ADD CONSTRAINT tasks_note_fk FOREIGN KEY (tenant_id, note_id) REFERENCES notes (tenant_id, id) NOT VALID;
ALTER TABLE tasks DROP CONSTRAINT tasks_old_check, ALTER COLUMN title DROP DEFAULT;
ALTER TABLE kpis NO FORCE ROW LEVEL SECURITY;
UPDATE kpis k SET name = 'truncate me; drop table kpis' FROM tasks t WHERE t.kpi_id = k.id;
ALTER TABLE kpis FORCE ROW LEVEL SECURITY;`
	goodDown = timeout + `ALTER TABLE tasks DROP COLUMN note_id; DROP TABLE notes;`
)

func files(up string) map[string]string {
	return map[string]string{
		"000101_baseline.up.sql":   "CREATE TABLE everything (id int);",
		"000101_baseline.down.sql": "SELECT 1;",
		"000102_notes.up.sql":      up,
		"000102_notes.down.sql":    goodDown,
	}
}

func without(s, part string) string {
	if !strings.Contains(s, part) {
		panic("fixture lacks " + part)
	}
	return strings.Replace(s, part, "", 1)
}

func TestRulesAcceptGoodMigrations(t *testing.T) {
	t.Parallel()
	for name, up := range map[string]string{
		"ordinary file":      goodFile,
		"index concurrently": `CREATE INDEX CONCURRENTLY tasks_title_idx ON tasks (tenant_id, title);`,
		"drop concurrently":  `DROP INDEX CONCURRENTLY tasks_title_idx;`,
		"validate later":     timeout + `ALTER TABLE tasks VALIDATE CONSTRAINT tasks_note_fk;`,
		"unique from index":  timeout + `ALTER TABLE tasks ADD CONSTRAINT tasks_uq UNIQUE USING INDEX tasks_uq_idx;`,
		"updated rows":       timeout + `WITH old AS (SELECT id FROM tasks) UPDATE tasks t SET title = (SELECT 'x') FROM old WHERE old.id = t.id;`,
		"narrowing policy":   timeout + `CREATE POLICY p ON tasks AS RESTRICTIVE USING (deleted_at IS NULL);`,
		"owner policy":       timeout + `CREATE POLICY p ON tasks FOR SELECT TO palemo_owner USING (true);`,
		"replaced function":  timeout + `CREATE OR REPLACE FUNCTION f() RETURNS int LANGUAGE sql AS $f$ SELECT 1; $f$;`,
	} {
		if got := lint(files(up), nil, nil); len(got) != 0 {
			t.Errorf("%s: %v", name, got)
		}
	}
}

func TestEveryRuleFailsOnItsDefect(t *testing.T) {
	t.Parallel()
	for name, c := range map[string]struct {
		up   string
		rule rule
		says string
	}{
		"empty file":                       {" ", ruleFiles, "no statement"},
		"no lock_timeout":                  {without(goodFile, timeout), ruleTimeout, "first statement"},
		"lock_timeout too long":            {strings.Replace(goodFile, "'5s'", "'60s'", 1), ruleTimeout, "at most"},
		"lock_timeout off":                 {strings.Replace(goodFile, "'5s'", "'0s'", 1), ruleTimeout, "at most"},
		"lock_timeout raised later":        {goodFile + "SET LOCAL lock_timeout = '9min';", ruleTimeout, "set again"},
		"session setting":                  {timeout + "SET search_path = '';", ruleTimeout, "leaks"},
		"session setting by function":      {timeout + "SELECT pg_catalog.set_config('search_path', '', false);", ruleTimeout, "leaks"},
		"commit":                           {timeout + "COMMIT; SELECT 1;", ruleTimeout, "transaction control"},
		"index on existing table":          {timeout + "CREATE INDEX x ON tasks (title);", ruleIndex, "CONCURRENTLY"},
		"unique index on existing table":   {timeout + "CREATE UNIQUE INDEX x ON public.tasks (title);", ruleIndex, "CONCURRENTLY"},
		"drop index":                       {timeout + "DROP INDEX tasks_title_idx;", ruleIndex, "CONCURRENTLY"},
		"concurrently with company":        {"CREATE INDEX CONCURRENTLY x ON tasks (title); SELECT 1;", ruleIndex, "exactly one"},
		"concurrently after lock_timeout":  {timeout + "CREATE INDEX CONCURRENTLY x ON tasks (title);", ruleIndex, "exactly one"},
		"concurrently if not exists":       {"CREATE INDEX CONCURRENTLY IF NOT EXISTS x ON tasks (title);", ruleIndex, "INVALID"},
		"concurrently without a name":      {"CREATE INDEX CONCURRENTLY ON tasks (title);", ruleIndex, "name"},
		"reindex":                          {timeout + "REINDEX TABLE tasks;", ruleIndex, "REINDEX"},
		"drop table":                       {timeout + "DROP TABLE tasks;", ruleDestructive, "DROP TABLE"},
		"drop table in dynamic SQL":        {timeout + "DO $$ BEGIN EXECUTE 'DROP TABLE tasks'; END; $$;", ruleDestructive, "DROP TABLE"},
		"drop column":                      {timeout + "ALTER TABLE tasks DROP COLUMN title;", ruleDestructive, "DROP COLUMN"},
		"drop column, short form":          {timeout + "ALTER TABLE tasks ADD COLUMN x int, DROP title;", ruleDestructive, "DROP COLUMN"},
		"truncate":                         {timeout + "TRUNCATE tasks;", ruleDestructive, "TRUNCATE"},
		"column type":                      {timeout + "ALTER TABLE tasks ALTER COLUMN title TYPE varchar(20);", ruleDestructive, "column type"},
		"set not null":                     {timeout + "ALTER TABLE tasks ALTER title SET NOT NULL;", ruleDestructive, "SET NOT NULL"},
		"constraint without not valid":     {timeout + "ALTER TABLE tasks ADD CONSTRAINT c CHECK (title <> '');", ruleDestructive, "ADD CONSTRAINT"},
		"second constraint not excused":    {timeout + "ALTER TABLE tasks ADD CONSTRAINT a CHECK (true) NOT VALID, ADD CONSTRAINT b CHECK (true);", ruleDestructive, "constraint b"},
		"rename":                           {timeout + "ALTER TABLE tasks RENAME COLUMN title TO name;", ruleDestructive, "RENAME"},
		"stored column":                    {timeout + "ALTER TABLE tasks ADD COLUMN n int GENERATED ALWAYS AS (length(title)) STORED;", ruleDestructive, "stored generated"},
		"drop policy":                      {timeout + "DROP POLICY tenant_isolation ON tasks;", ruleDestructive, "DROP POLICY"},
		"disable rls":                      {timeout + "ALTER TABLE tasks DISABLE ROW LEVEL SECURITY;", ruleTenant, "DISABLE"},
		"no force left open":               {without(goodFile, "ALTER TABLE kpis FORCE ROW LEVEL SECURITY;"), ruleTenant, "not followed by FORCE"},
		"table without force":              {without(goodFile, ", FORCE ROW LEVEL SECURITY"), ruleTenant, "table notes needs"},
		"table without enable":             {without(goodFile, "ENABLE ROW LEVEL SECURITY, "), ruleTenant, "table notes needs"},
		"table without policy":             {timeout + "CREATE TABLE a (tenant_id uuid NOT NULL); ALTER TABLE a ENABLE ROW LEVEL SECURITY; ALTER TABLE a FORCE ROW LEVEL SECURITY;", ruleTenant, "policy with app_current_tenant_id() (false)"},
		"policy open to everyone":          {timeout + "CREATE POLICY p ON tasks USING (true);", ruleTenant, "does not filter"},
		"policy opened with OR":            {timeout + "CREATE POLICY p ON tasks USING (tenant_id = app_current_tenant_id() OR tenant_id IS NOT NULL);", ruleTenant, "does not filter by exactly"},
		"policy with an open check":        {timeout + "CREATE POLICY p ON tasks USING (tenant_id = app_current_tenant_id()) WITH CHECK (true);", ruleTenant, "does not filter by exactly"},
		"policy for owner and application": {timeout + "CREATE POLICY p ON tasks FOR SELECT TO palemo_owner, palemo_app USING (true);", ruleTenant, "does not filter by exactly"},
		"alter policy":                     {timeout + "ALTER POLICY tenant_isolation ON tasks USING (tenant_id = app_current_tenant_id());", ruleDestructive, "ALTER POLICY"},
		"alter policy in a block":          {timeout + "DO $$ BEGIN ALTER POLICY tenant_isolation ON tasks USING (true); END; $$;", ruleDestructive, "ALTER POLICY"},
		"disable rls in a block":           {timeout + "DO $$ BEGIN IF true THEN ALTER TABLE tasks DISABLE ROW LEVEL SECURITY; END IF; END; $$;", ruleTenant, "DISABLE"},
		"delete all rows":                  {timeout + "ALTER TABLE tasks NO FORCE ROW LEVEL SECURITY; DELETE FROM tasks; ALTER TABLE tasks FORCE ROW LEVEL SECURITY;", ruleDestructive, "DELETE FROM tasks"},
		"delete some rows":                 {timeout + "DELETE FROM ONLY public.tasks WHERE title = '';", ruleDestructive, "DELETE FROM tasks"},
		"delete in a CTE":                  {timeout + "WITH gone AS (DELETE FROM tasks RETURNING id) SELECT count(*) FROM gone;", ruleDestructive, "DELETE FROM tasks"},
		"delete in a block":                {timeout + "DO $$ BEGIN DELETE FROM tasks; END; $$;", ruleDestructive, "DELETE FROM tasks"},
		"update all rows":                  {timeout + "UPDATE tasks AS t SET title = (SELECT name FROM kpis WHERE id = t.kpi_id);", ruleDestructive, "UPDATE tasks without WHERE"},
		"update where true":                {timeout + "UPDATE tasks SET title = '' WHERE true;", ruleDestructive, "UPDATE tasks without WHERE"},
		"drop trigger":                     {timeout + "DROP TRIGGER audit_events_append_only ON audit_events;", ruleDestructive, "DROP TRIGGER"},
		"disable trigger":                  {timeout + "ALTER TABLE audit_events DISABLE TRIGGER ALL;", ruleDestructive, "disabled trigger"},
		"drop function cascade":            {timeout + "DROP FUNCTION task_search_ids CASCADE;", ruleDestructive, "CASCADE"},
		"tenant_id added without rls":      {timeout + "ALTER TABLE river_job ADD COLUMN tenant_id uuid;", ruleTenant, "table river_job needs"},
		"table without unique (tenant,id)": {without(goodFile, ",\n    UNIQUE (tenant_id, id),\n    FOREIGN KEY (tenant_id, id) REFERENCES tasks (tenant_id, id) ON DELETE CASCADE"), ruleTenant, "UNIQUE (tenant_id, id)"},
		"table without tenant_id":          {timeout + "CREATE TABLE codes (code text PRIMARY KEY);", ruleGlobalTable, "no tenant_id"},
		"grant to public":                  {timeout + "GRANT SELECT ON tasks TO PUBLIC;", ruleGrant, "only palemo_app"},
		"grant all":                        {timeout + "GRANT ALL ON tasks TO palemo_app;", ruleGrant, "only the rights"},
		"grant option":                     {timeout + "GRANT SELECT ON tasks TO palemo_app WITH GRANT OPTION;", ruleGrant, "only palemo_app"},
		"default privileges":               {timeout + "ALTER DEFAULT PRIVILEGES GRANT SELECT ON TABLES TO palemo_app;", ruleGrant, "default privileges"},
		"bypassrls":                        {timeout + "ALTER ROLE palemo_app BYPASSRLS;", ruleGrant, "roles"},
		"definer without search_path":      {without(goodFile, " SET search_path = pg_catalog, public, pg_temp"), ruleFunction, "search_path"},
		"definer without revoke":           {without(goodFile, "REVOKE ALL ON FUNCTION notes_count() FROM PUBLIC;"), ruleFunction, "notes_count needs REVOKE"},
		"function without revoke":          {without(goodFile, "REVOKE ALL ON FUNCTION notes_guard() FROM PUBLIC;"), ruleFunction, "notes_guard needs REVOKE"},
		"definer by alter":                 {timeout + "ALTER FUNCTION f() SECURITY DEFINER;", ruleFunction, "ALTER FUNCTION"},
		"dev login":                        {timeout + "CREATE FUNCTION auth_dev_login_lookup(text) RETURNS int LANGUAGE sql AS 'SELECT 1'; REVOKE ALL ON FUNCTION auth_dev_login_lookup(text) FROM PUBLIC;", ruleDevLogin, "devlogindb"},
	} {
		got := lint(files(c.up), nil, nil)
		if !slices.ContainsFunc(got, func(f finding) bool {
			return f.rule == c.rule && f.file == "000102_notes.up.sql" && strings.Contains(f.message, c.says)
		}) {
			t.Errorf("%s: want %s with %q, got %v", name, c.rule, c.says, got)
		}
	}
}

func TestFileNumbersPairsAndReleasedFiles(t *testing.T) {
	t.Parallel()
	good := files(goodFile)
	released := map[string]string{}
	for file, sql := range good {
		released[file] = checksum(sql)
	}
	change := func(edit func(map[string]string)) map[string]string {
		m := maps.Clone(good)
		edit(m)
		return m
	}
	if got := lint(good, released, nil); len(got) != 0 {
		t.Fatalf("control: %v", got)
	}
	for name, c := range map[string]struct {
		files map[string]string
		rule  rule
		says  string
	}{
		"released file changed": {change(func(m map[string]string) { m["000102_notes.up.sql"] += "\n" }), ruleReleased, "changed"},
		"baseline changed":      {change(func(m map[string]string) { m["000101_baseline.up.sql"] += "\n" }), ruleReleased, "changed"},
		"released file missing": {change(func(m map[string]string) { delete(m, "000102_notes.down.sql") }), ruleReleased, "missing"},
		"no down file":          {change(func(m map[string]string) { m["000103_x.up.sql"] = timeout + "SELECT 1;" }), ruleFiles, "both"},
		"number used twice":     {change(func(m map[string]string) { m["000102_x.up.sql"] = timeout + "SELECT 1;" }), ruleFiles, "already used"},
		"number too low":        {change(func(m map[string]string) { m["000099_x.up.sql"] = timeout + "SELECT 1;" }), ruleFiles, "above 000102"},
		"bad name":              {change(func(m map[string]string) { m["103-x.sql"] = "" }), ruleFiles, "name must be"},
		"a second baseline gets no exemption": {change(func(m map[string]string) {
			m["000103_new_baseline.up.sql"] = "DROP TABLE tasks;"
			m["000103_new_baseline.down.sql"] = timeout + "SELECT 1;"
		}), ruleDestructive, "DROP TABLE"},
	} {
		got := lint(c.files, released, nil)
		if !slices.ContainsFunc(got, func(f finding) bool { return f.rule == c.rule && strings.Contains(f.message, c.says) }) {
			t.Errorf("%s: want %s with %q, got %v", name, c.rule, c.says, got)
		}
	}
}

func TestExceptionsAreNarrowAndUsed(t *testing.T) {
	t.Parallel()
	drop := files(timeout + "ALTER TABLE tasks DROP COLUMN old_a; ALTER TABLE tasks DROP COLUMN old_b;")
	const reason = "no release reads this column since 000102"
	excuse := func(r rule, contains, why string) exception {
		return exception{File: "000102_notes.up.sql", Rule: r, Contains: contains, Reason: why}
	}
	for name, c := range map[string]struct {
		files      map[string]string
		exceptions []exception
		left       int
	}{
		"one column":                {drop, []exception{excuse(ruleDestructive, "drop column old_a", reason)}, 1},
		"both columns":              {drop, []exception{excuse(ruleDestructive, "old_a", reason), excuse(ruleDestructive, "old_b", reason)}, 0},
		"no reason":                 {drop, []exception{excuse(ruleDestructive, "old_a", ""), excuse(ruleDestructive, "old_b", reason)}, 1},
		"empty match":               {drop, []exception{excuse(ruleDestructive, "", reason)}, 3},
		"unused":                    {files(goodFile), []exception{excuse(ruleDestructive, "old_a", reason)}, 1},
		"rule that is never waived": {files(timeout + "GRANT SELECT ON tasks TO PUBLIC;"), []exception{excuse(ruleGrant, "PUBLIC", reason)}, 2},
	} {
		if got := lint(c.files, nil, c.exceptions); len(got) != c.left {
			t.Errorf("%s: %d finding(s) left, want %d: %v", name, len(got), c.left, got)
		}
	}
}

func TestBaseBranchFilesStayUnchangedUnlessTheBaselineReplacedThem(t *testing.T) {
	t.Parallel()
	head := files(goodFile)
	if got := compareWithBase(head, head); len(got) != 0 {
		t.Errorf("same files: %v", got)
	}
	oldChain := map[string]string{"000001_a.up.sql": "x", "000101_b.up.sql": "y"}
	if got := compareWithBase(head, oldChain); len(got) != 0 {
		t.Errorf("chain replaced by the baseline: %v", got)
	}
	changed, removed := maps.Clone(head), maps.Clone(head)
	changed["000101_baseline.up.sql"] += " "
	delete(removed, "000102_notes.up.sql")
	for name, h := range map[string]map[string]string{"changed": changed, "removed": removed} {
		if got := compareWithBase(h, head); len(got) != 1 {
			t.Errorf("%s: %v, want one finding", name, got)
		}
	}
}

func TestReleaseRecordsNewFilesOnceAndOnlyWhenClean(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	folder := filepath.Join(dir, migrationsFolder)
	write := func(path, content string) {
		t.Helper()
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(folder, 0o700); err != nil {
		t.Fatal(err)
	}
	write(filepath.Join(dir, releasedFile), "")
	for file, sql := range files(timeout + "DROP TABLE tasks;") {
		write(filepath.Join(folder, file), sql)
	}
	var out strings.Builder
	if err := run(dir, "", true, &out); err == nil {
		t.Fatal("release recorded a migration that breaks the rules")
	}
	write(filepath.Join(folder, "000102_notes.up.sql"), goodFile)
	if err := run(dir, "", true, &out); err != nil {
		t.Fatalf("release: %v\n%s", err, out.String())
	}
	released, err := readReleased(filepath.Join(dir, releasedFile))
	if err != nil || len(released) != 4 {
		t.Fatalf("recorded %d files, %v", len(released), err)
	}
	write(filepath.Join(folder, "000102_notes.up.sql"), goodFile+"\n")
	if err := run(dir, "", true, &out); err == nil {
		t.Fatal("release overwrote the checksum of a released migration")
	}
}
