package main

import (
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strings"
	"time"
)

type rule string

const (
	ruleFiles       rule = "files"
	ruleReleased    rule = "released"
	ruleTimeout     rule = "timeout"
	ruleIndex       rule = "index"
	ruleDestructive rule = "destructive"
	ruleTenant      rule = "tenant-table"
	ruleGlobalTable rule = "global-table"
	ruleGrant       rule = "grant"
	ruleFunction    rule = "function"
	ruleDevLogin    rule = "dev-login"
	ruleException   rule = "exception"
)

var excusableRules = []rule{ruleDestructive, ruleGlobalTable, ruleIndex}

const longestOrdinaryLockTimeout = 5 * time.Second

type finding struct {
	file    string
	rule    rule
	message string
}

func (f finding) String() string { return fmt.Sprintf("%s: %s: %s", f.file, f.rule, f.message) }

const tenantFilter = `\( (?:\( )?tenant_id = app_current_tenant_id \( \)(?: \))? \)`

const name = `(?:if (?:not )?exists )?(?:only )?([a-z0-9_]+)`

var (
	createTable       = regexp.MustCompile(`^create (?:unlogged )?table ` + name)
	createTempTable   = regexp.MustCompile(`^create (?:global |local )?temp(?:orary)? table `)
	columnTenantID    = regexp.MustCompile(`[(,] tenant_id [a-z]`)
	columnID          = regexp.MustCompile(`[(,] id [a-z]`)
	uniqueTenantAndID = regexp.MustCompile(`(?:unique|primary key) \( tenant_id , id \)`)
	alterTable        = regexp.MustCompile(`^alter table ` + name + ` (.*)$`)
	addTenantID       = regexp.MustCompile(`^add (?:column )?(?:if not exists )?tenant_id `)

	createIndex     = regexp.MustCompile(`\bcreate (?:unique )?index (concurrently )?(if not exists )?(?:([a-z0-9_]+) )?on (?:only )?([a-z0-9_]+)`)
	dropIndex       = regexp.MustCompile(`\bdrop index (concurrently )?` + name)
	reindex         = regexp.MustCompile(`^reindex `)
	anyConcurrently = regexp.MustCompile(`\bconcurrently\b`)

	sessionSetting     = regexp.MustCompile(`^(?:set (?:session )?(?:[a-z_]+)|reset )`)
	allowedSetting     = regexp.MustCompile(`^set (?:local|constraints) `)
	sessionSetConfig   = regexp.MustCompile(`\bset_config \( .* , false \)`)
	localLockTimeout   = regexp.MustCompile(`^set local lock_timeout (?:=|to) '([^']*)'$`)
	transactionControl = regexp.MustCompile(`^(?:begin(?: transaction| work| isolation.*)?|start transaction.*|commit.*|rollback.*|end(?: transaction| work)?)$`)

	destructiveAnywhere = []struct {
		pattern *regexp.Regexp
		what    string
	}{
		{regexp.MustCompile(`\bdrop table\b`), "DROP TABLE deletes data"},
		{regexp.MustCompile(`\bdrop schema\b`), "DROP SCHEMA deletes data"},
		{regexp.MustCompile(`\bdrop policy\b`), "DROP POLICY can open or close rows of a tenant"},
		{regexp.MustCompile(`\balter policy\b`), "ALTER POLICY can open or close rows of a tenant"},
		{regexp.MustCompile(`(?:^| )truncate `), "TRUNCATE deletes data"},
		{regexp.MustCompile(`^(?:vacuum|cluster)\b`), "VACUUM and CLUSTER do not belong in a migration"},
	}
	foreignKeyAction = regexp.MustCompile(`\bon (?:delete|update) cascade\b`)
	cascade          = regexp.MustCompile(`\bcascade\b`)
	definesRoutine   = regexp.MustCompile(`^create (?:or replace )?(?:function|procedure)\b`)
	dropTrigger      = regexp.MustCompile(`\bdrop trigger (?:if exists )?[a-z0-9_]+ on ([a-z0-9_]+)`)
	deleteRows       = regexp.MustCompile(`\bdelete from (?:only )?([a-z0-9_]+)`)
	updateRows       = regexp.MustCompile(`\bupdate (?:only )?([a-z0-9_]+)(?: (?:as )?[a-z0-9_]+)? set `)
	limitsRows       = regexp.MustCompile(`\bwhere (.*)$`)
	alwaysTrue       = regexp.MustCompile(`^(?:\( )*(?:true|1 = 1)(?: \))*(?: returning .*)?$`)
	destructiveAlter = []struct {
		pattern *regexp.Regexp
		what    string
	}{
		{regexp.MustCompile(`^drop (?:column\b|(?:if exists )?[a-z0-9_]+(?: cascade| restrict)?$)`), "DROP COLUMN deletes data and breaks the running release"},
		{regexp.MustCompile(`^alter (?:column )?[a-z0-9_]+ (?:set data )?type\b`), "changing a column type rewrites the table under an exclusive lock"},
		{regexp.MustCompile(`^alter .* set not null$`), "SET NOT NULL scans the table under an exclusive lock; add CHECK (col IS NOT NULL) NOT VALID and validate it first"},
		{regexp.MustCompile(`^disable trigger\b|^enable replica trigger\b`), "a disabled trigger stops guarding history and counters"},
		{regexp.MustCompile(`^rename\b`), "RENAME breaks the running release"},
		{regexp.MustCompile(`^set (?:un)?logged\b|^set tablespace\b`), "this rewrites the table under an exclusive lock"},
		{regexp.MustCompile(`^add .*\bgenerated always as \(.*\) stored\b`), "a stored generated column rewrites the table under an exclusive lock"},
	}
	disableRLS      = regexp.MustCompile(`^disable row level security$`)
	noForceRLS      = regexp.MustCompile(`^no force row level security$`)
	forceRLS        = regexp.MustCompile(`^force row level security$`)
	enableRLS       = regexp.MustCompile(`^enable row level security$`)
	addConstraint   = regexp.MustCompile(`^add (?:constraint [a-z0-9_]+ )?(?:check|foreign key|unique|primary key|exclude)\b`)
	harmlessAdd     = regexp.MustCompile(`\bnot valid\b|\b(?:unique|primary key) using index\b`)
	createPolicy    = regexp.MustCompile(`^create policy [a-z0-9_]+ on ([a-z0-9_]+) (.*)$`)
	tenantPolicy    = regexp.MustCompile(`^(?:as permissive )?(?:for all )?(?:to (?:palemo_app|public) )?using ` + tenantFilter + `(?: with check ` + tenantFilter + `)?$`)
	narrowingPolicy = regexp.MustCompile(`^as restrictive `)
	ownerOnlyPolicy = regexp.MustCompile(`^(?:as permissive )?(?:for (?:select|delete) )to palemo_owner using `)

	grant            = regexp.MustCompile(`^grant (.*?)(?: on .*)? to (.*)$`)
	broadPrivilege   = regexp.MustCompile(`\b(?:all|truncate|references|trigger|maintain|create)\b`)
	roleOrDefaultACL = regexp.MustCompile(`^(?:create|alter|drop) (?:role|user|group)\b|^alter default privileges\b|\bowner to\b|\bbypassrls\b`)

	createFunction  = regexp.MustCompile(`^create (or replace )?(?:function|procedure) ([a-z0-9_]+)`)
	alterDefiner    = regexp.MustCompile(`^alter (?:function|procedure|routine) .*\bsecurity definer\b`)
	securityDefiner = regexp.MustCompile(`\bsecurity definer\b`)
	fixedSearchPath = regexp.MustCompile(`\bset search_path (?:=|to) `)
)

type migration struct {
	file       string
	number     string
	up         bool
	sql        string
	statements []statement
}

func checkContent(m migration, tablesOfThisMigration []string) []finding {
	var out []finding
	report := func(r rule, format string, args ...any) {
		out = append(out, finding{m.file, r, fmt.Sprintf(format, args...)})
	}
	if len(m.statements) == 0 {
		report(ruleFiles, "the file has no statement")
		return out
	}
	concurrent := slices.ContainsFunc(m.statements, func(s statement) bool { return anyConcurrently.MatchString(s.text()) })
	checkTimeouts(m, concurrent, report)

	var all []statement
	for _, s := range m.statements {
		all = append(all, s.expanded()...)
	}
	own := func(table string) bool { return slices.Contains(tablesOfThisMigration, table) }
	checkIndexes(all, m.up, own, report)
	if m.up {
		checkDestructive(all, own, report)
		checkTables(all, report)
	}
	checkRights(all, m.up, report)
	return out
}

func alterActions(text string) []string {
	var out []string
	depth, start := 0, 0
	for i, r := range text {
		switch {
		case r == '(':
			depth++
		case r == ')':
			depth--
		case r == ',' && depth == 0:
			out = append(out, strings.TrimSpace(text[start:i]))
			start = i + 1
		}
	}
	return append(out, strings.TrimSpace(text[start:]))
}

type reporter func(r rule, format string, args ...any)

func checkTimeouts(m migration, concurrent bool, report reporter) {
	if concurrent {
		if len(m.statements) != 1 {
			report(ruleIndex, "CONCURRENTLY needs a file with exactly one statement, found %d", len(m.statements))
		}
		return
	}
	first := localLockTimeout.FindStringSubmatch(m.statements[0].render(true))
	if first == nil {
		report(ruleTimeout, "the first statement must be SET LOCAL lock_timeout = '5s'")
	} else if d, err := time.ParseDuration(first[1]); err != nil || d <= 0 || d > longestOrdinaryLockTimeout {
		report(ruleTimeout, "lock_timeout %q must be above 0 and at most %s", first[1], longestOrdinaryLockTimeout)
	}
	for i, s := range m.statements {
		text := s.text()
		if i > 0 && strings.HasPrefix(text, "set local lock_timeout") {
			report(ruleTimeout, "lock_timeout is set again: %s", s.render(true))
		}
		if sessionSetting.MatchString(text) && !allowedSetting.MatchString(text) || sessionSetConfig.MatchString(text) {
			report(ruleTimeout, "session-level setting leaks into the next migration: %s", text)
		}
		if transactionControl.MatchString(text) {
			report(ruleTimeout, "transaction control ends SET LOCAL early: %s", text)
		}
	}
}

func tablesCreatedBy(all []statement) []string {
	var tables []string
	for _, s := range all {
		if m := createTable.FindStringSubmatch(s.text()); m != nil {
			tables = append(tables, m[1])
		}
	}
	return tables
}

func checkIndexes(all []statement, up bool, own func(string) bool, report reporter) {
	var created []string
	for _, s := range all {
		text := s.text()
		if m := createIndex.FindStringSubmatch(text); m != nil {
			created = append(created, m[3])
			switch {
			case m[1] == "" && !own(m[4]):
				report(ruleIndex, "CREATE INDEX on the existing table %s must be CONCURRENTLY in its own file", m[4])
			case m[1] != "" && m[2] != "":
				report(ruleIndex, "CREATE INDEX CONCURRENTLY IF NOT EXISTS accepts an INVALID index; remove IF NOT EXISTS")
			case m[1] != "" && m[3] == "":
				report(ruleIndex, "CREATE INDEX CONCURRENTLY needs a name so an INVALID index can be dropped")
			}
		}
		if m := dropIndex.FindStringSubmatch(text); m != nil && m[1] == "" && !slices.Contains(created, m[2]) {
			report(ruleIndex, "DROP INDEX %s must be CONCURRENTLY in its own file", m[2])
		}
		if m := dropIndex.FindStringSubmatch(text); m != nil && m[1] != "" && !up && !strings.Contains(text, "if exists") {
			report(ruleIndex, "DROP INDEX CONCURRENTLY %s in a down file needs IF EXISTS so it can be repeated", m[2])
		}
		if reindex.MatchString(text) && !anyConcurrently.MatchString(text) {
			report(ruleIndex, "REINDEX must be CONCURRENTLY in its own file")
		}
	}
}

func checkDestructive(all []statement, own func(string) bool, report reporter) {
	openForce := map[string]bool{}
	for _, s := range all {
		text := s.text()
		for _, d := range destructiveAnywhere {
			if d.pattern.MatchString(text) {
				report(ruleDestructive, "%s: %s", d.what, text)
			}
		}
		checkRows(text, own, report)
		m := alterTable.FindStringSubmatch(text)
		if m == nil {
			continue
		}
		table := m[1]
		for _, action := range alterActions(m[2]) {
			switch {
			case disableRLS.MatchString(action):
				report(ruleTenant, "DISABLE ROW LEVEL SECURITY on %s", table)
			case noForceRLS.MatchString(action):
				openForce[table] = true
			case forceRLS.MatchString(action):
				delete(openForce, table)
			}
			if own(table) {
				continue
			}
			for _, d := range destructiveAlter {
				if d.pattern.MatchString(action) {
					report(ruleDestructive, "%s: alter table %s %s", d.what, table, action)
				}
			}
			if addConstraint.MatchString(action) && !harmlessAdd.MatchString(action) {
				report(ruleDestructive, "ADD CONSTRAINT scans the table under a lock; use NOT VALID or USING INDEX, then VALIDATE CONSTRAINT in a later file: alter table %s %s", table, action)
			}
		}
	}
	for _, table := range slices.Sorted(maps.Keys(openForce)) {
		report(ruleTenant, "NO FORCE ROW LEVEL SECURITY on %s is not followed by FORCE", table)
	}
}

func checkRows(text string, own func(string) bool, report reporter) {
	if cascade.MatchString(foreignKeyAction.ReplaceAllString(text, "")) {
		report(ruleDestructive, "CASCADE removes objects this file does not name: %s", text)
	}
	if definesRoutine.MatchString(text) {
		return
	}
	for _, m := range dropTrigger.FindAllStringSubmatch(text, -1) {
		if !own(m[1]) {
			report(ruleDestructive, "DROP TRIGGER stops guarding history and counters of %s: %s", m[1], text)
		}
	}
	for _, m := range deleteRows.FindAllStringSubmatch(text, -1) {
		if !own(m[1]) {
			report(ruleDestructive, "DELETE FROM %s deletes data: %s", m[1], text)
		}
	}
	for _, m := range updateRows.FindAllStringSubmatchIndex(text, -1) {
		table := text[m[2]:m[3]]
		if condition := limitsRows.FindStringSubmatch(sameLevel(text[m[1]:])); !own(table) && (condition == nil || alwaysTrue.MatchString(condition[1])) {
			report(ruleDestructive, "UPDATE %s without WHERE overwrites every row: %s", table, text)
		}
	}
}

func sameLevel(text string) string {
	var out strings.Builder
	depth := 0
	for _, r := range text {
		switch {
		case r == '(':
			depth++
		case r == ')' && depth == 0:
			return out.String()
		case r == ')':
			depth--
		case depth == 0:
			out.WriteRune(r)
		}
	}
	return out.String()
}

func checkTables(all []statement, report reporter) {
	requireIsolation := func(table string) {
		var enabled, forced, policy bool
		for _, s := range all {
			text := s.text()
			if m := alterTable.FindStringSubmatch(text); m != nil && m[1] == table {
				actions := alterActions(m[2])
				enabled = enabled || slices.ContainsFunc(actions, enableRLS.MatchString)
				forced = forced || slices.ContainsFunc(actions, forceRLS.MatchString)
			}
			if m := createPolicy.FindStringSubmatch(text); m != nil && m[1] == table {
				policy = policy || tenantPolicy.MatchString(m[2])
			}
		}
		if !enabled || !forced || !policy {
			report(ruleTenant, "table %s needs ENABLE (%t), FORCE ROW LEVEL SECURITY (%t) and a policy with app_current_tenant_id() (%t) in this file", table, enabled, forced, policy)
		}
	}
	for _, s := range all {
		text := s.text()
		if createTempTable.MatchString(text) {
			continue
		}
		if m := createTable.FindStringSubmatch(text); m != nil {
			if !columnTenantID.MatchString(text) {
				report(ruleGlobalTable, "table %s has no tenant_id", m[1])
				continue
			}
			requireIsolation(m[1])
			if columnID.MatchString(text) && !uniqueTenantAndID.MatchString(text) {
				report(ruleTenant, "table %s needs UNIQUE (tenant_id, id) for composite foreign keys", m[1])
			}
		}
		if m := alterTable.FindStringSubmatch(text); m != nil && slices.ContainsFunc(alterActions(m[2]), addTenantID.MatchString) {
			requireIsolation(m[1])
		}
		if m := createPolicy.FindStringSubmatch(text); m != nil && !tenantPolicy.MatchString(m[2]) &&
			!narrowingPolicy.MatchString(m[2]) && !ownerOnlyPolicy.MatchString(m[2]) {
			report(ruleTenant, "the policy on %s does not filter by exactly tenant_id = app_current_tenant_id()", m[1])
		}
	}
}

func checkRights(all []statement, up bool, report reporter) {
	revokedFromPublic := func(function string) bool {
		pattern := regexp.MustCompile(`^revoke (?:all|execute).* on (?:function|procedure|routine) (?:.* , )?` + regexp.QuoteMeta(function) + ` \(.* from public\b`)
		return slices.ContainsFunc(all, func(s statement) bool { return pattern.MatchString(s.text()) })
	}
	for _, s := range all {
		text := s.text()
		if m := grant.FindStringSubmatch(text); m != nil {
			if m[2] != "palemo_app" {
				report(ruleGrant, "only palemo_app may receive rights: %s", text)
			}
			if broadPrivilege.MatchString(m[1]) {
				report(ruleGrant, "grant only the rights the application uses: %s", text)
			}
		}
		if roleOrDefaultACL.MatchString(text) {
			report(ruleGrant, "roles, owners and default privileges do not belong in a migration: %s", text)
		}
		if !up {
			continue
		}
		if alterDefiner.MatchString(text) {
			report(ruleFunction, "ALTER FUNCTION … SECURITY DEFINER hides the change; recreate the function: %s", text)
		}
		m := createFunction.FindStringSubmatch(text)
		if m == nil {
			continue
		}
		definer := securityDefiner.MatchString(text)
		if definer && !fixedSearchPath.MatchString(text) {
			report(ruleFunction, "SECURITY DEFINER function %s needs SET search_path", m[2])
		}
		if (definer || m[1] == "") && !revokedFromPublic(m[2]) {
			report(ruleFunction, "function %s needs REVOKE ALL ON FUNCTION … FROM PUBLIC in this file", m[2])
		}
	}
}
