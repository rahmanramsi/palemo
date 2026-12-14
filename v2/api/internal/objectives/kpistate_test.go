package objectives

import (
	"reflect"
	"testing"
	"uuid"
)

// Every kpiState field takes part in equal (F7: a field missing there would
// turn a real change into a silent no-op).
func TestKpiStateEqualCoversEveryField(t *testing.T) {
	f, s, id := 1.5, "x", uuid.New()
	base := kpiState{Name: "n", Unit: &s, Baseline: &f, Target: &f, Source: "manual", Actual: &f, Direction: "higher_is_better",
		PicID: &id, Frequency: "monthly", Aggregation: "sum", Definition: &s, TrackingOnly: false}
	if !base.equal(base) {
		t.Fatal("state not equal to itself")
	}
	typ := reflect.TypeOf(base)
	for i := range typ.NumField() {
		other := base
		v := reflect.ValueOf(&other).Elem().Field(i)
		switch v.Kind() {
		case reflect.String:
			v.SetString(v.String() + "-changed")
		case reflect.Bool:
			v.SetBool(!v.Bool())
		case reflect.Pointer:
			v.Set(reflect.Zero(v.Type())) // set → nil
		default:
			t.Fatalf("field %s: unhandled kind %s", typ.Field(i).Name, v.Kind())
		}
		if base.equal(other) {
			t.Errorf("kpiState.equal ignores field %s", typ.Field(i).Name)
		}
	}
}
