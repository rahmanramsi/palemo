package plans_test

import (
	"testing"

	"github.com/palemo/palemo/api/internal/loadtest/plans"
)

const message = `duration: 1.2 ms  plan:
{"Query Text":"-- name: ListThings :many\nSELECT 1","Plan":{"Node Type":"Nested Loop","Shared Hit Blocks":40,"Shared Read Blocks":2,"Plans":[
{"Node Type":"Seq Scan","Relation Name":"tasks","Actual Rows":5,"Actual Loops":3,"Rows Removed by Filter":2000},
{"Node Type":"Index Scan","Relation Name":"comments","Actual Rows":9000,"Actual Loops":1}]}}`

func TestStaticFindsFullScansInAPlan(t *testing.T) {
	p, isPlan, err := plans.Parse(message)
	if err != nil || !isPlan {
		t.Fatalf("plan %v, %v", isPlan, err)
	}
	if p.Blocks() != 42 {
		t.Errorf("blocks = %d", p.Blocks())
	}
	if got := p.Scans(1000, nil); len(got) != 1 || got[0].Table != "tasks" || got[0].Rows != 2005 {
		t.Errorf("scans = %v", got)
	}
	if got := p.Scans(3000, nil); len(got) != 0 {
		t.Errorf("a scan below the limit was reported: %v", got)
	}
	if got := p.Scans(1000, []string{"tasks"}); len(got) != 0 {
		t.Errorf("an excepted table was reported: %v", got)
	}
}

func TestStaticIgnoresOtherNotices(t *testing.T) {
	if _, isPlan, err := plans.Parse("relation exists, skipping"); isPlan || err != nil {
		t.Errorf("plan %v, %v", isPlan, err)
	}
	if _, isPlan, err := plans.Parse("plan:\n{broken"); !isPlan || err == nil {
		t.Errorf("a broken plan was accepted: %v, %v", isPlan, err)
	}
}
