package auditview

import (
	"testing"

	"github.com/palemo/palemo/v2/api/internal/audit"
)

// Rows recorded before the AuditEntityType enum keep their old value; the
// response must still be an enum value.
func TestEntityTypeLegacyMapping(t *testing.T) {
	t.Parallel()
	if got := entityType("knowledge"); got != audit.EntityKnowledgeItem {
		t.Errorf("entityType(knowledge) = %q, want %q", got, audit.EntityKnowledgeItem)
	}
	for _, v := range audit.EntityTypes {
		if got := entityType(v); got != v {
			t.Errorf("entityType(%q) = %q", v, got)
		}
	}
	for legacy, v := range legacyEntityTypes {
		if !audit.ValidEntityType(v) || audit.ValidEntityType(legacy) {
			t.Errorf("legacy mapping %q→%q must map a non-enum value to an enum value", legacy, v)
		}
	}
}
