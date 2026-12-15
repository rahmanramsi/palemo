package auditview

import (
	"testing"

	"github.com/palemo/palemo/v2/api/internal/audit"
)

func TestPreEnumEntityTypesOfAppendOnlyRowsAreReturnedAsEnumValues(t *testing.T) {
	t.Parallel()
	if got := enumEntityType("knowledge"); got != audit.EntityKnowledgeItem {
		t.Errorf("entityType(knowledge) = %q, want %q", got, audit.EntityKnowledgeItem)
	}
	for _, v := range audit.EntityTypes {
		if got := enumEntityType(v); got != v {
			t.Errorf("entityType(%q) = %q", v, got)
		}
	}
	for legacy, v := range preEnumEntityTypesOfAppendOnlyRows {
		if !audit.ValidEntityType(v) || audit.ValidEntityType(legacy) {
			t.Errorf("legacy mapping %q→%q must map a non-enum value to an enum value", legacy, v)
		}
	}
}
