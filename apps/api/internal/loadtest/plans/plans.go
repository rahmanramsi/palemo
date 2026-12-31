package plans

import (
	"encoding/json/v2"
	"fmt"
	"slices"
	"strings"
	"sync"

	"github.com/jackc/pgx/v5/pgconn"
)

type Node struct {
	Type      string  `json:"Node Type"`
	Relation  string  `json:"Relation Name"`
	Filter    string  `json:"Filter"`
	Rows      float64 `json:"Actual Rows"`
	Loops     float64 `json:"Actual Loops"`
	Removed   float64 `json:"Rows Removed by Filter"`
	Index     string  `json:"Index Name"`
	IndexCond string  `json:"Index Cond"`
	Hit       int64   `json:"Shared Hit Blocks"`
	Read      int64   `json:"Shared Read Blocks"`
	Plans     []Node  `json:"Plans"`
}

type Plan struct {
	Query string `json:"Query Text"`
	Root  Node   `json:"Plan"`
}

func (p Plan) Blocks() int64 { return p.Root.Hit + p.Root.Read }

type Scan struct {
	Table string
	Rows  int64
}

func (p Plan) Scans(moreThan int64, except []string) []Scan {
	var out []Scan
	var walk func(Node)
	walk = func(n Node) {
		read := int64(n.Rows + n.Removed)
		if n.Type == "Seq Scan" && read > moreThan && !slices.Contains(except, n.Relation) {
			out = append(out, Scan{Table: n.Relation, Rows: read})
		}
		for _, child := range n.Plans {
			walk(child)
		}
	}
	walk(p.Root)
	return out
}

func Parse(message string) (Plan, bool, error) {
	_, body, ok := strings.Cut(message, "plan:\n")
	if !ok {
		return Plan{}, false, nil
	}
	var p Plan
	if err := json.Unmarshal([]byte(body), &p); err != nil {
		return Plan{}, true, fmt.Errorf("plan: %w", err)
	}
	return p, true, nil
}

type Collector struct {
	mu    sync.Mutex
	plans []Plan
	err   error
}

func (c *Collector) Notice(_ *pgconn.PgConn, n *pgconn.Notice) {
	p, isPlan, err := Parse(n.Message)
	if !isPlan {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if err != nil {
		c.err = err
		return
	}
	c.plans = append(c.plans, p)
}

func (c *Collector) Take() ([]Plan, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	taken, err := c.plans, c.err
	c.plans, c.err = nil, nil
	return taken, err
}

func Settings(database string) []string {
	var out []string
	for name, value := range map[string]string{
		"log_min_duration": "0", "log_analyze": "on", "log_buffers": "on", "log_timing": "off", "log_format": "json",
		"log_nested_statements": "on", "log_level": "notice",
	} {
		out = append(out, fmt.Sprintf("ALTER DATABASE %s SET auto_explain.%s = '%s'", database, name, value))
	}
	slices.Sort(out)
	return out
}

func (p Plan) String() string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s: %d blocks\n", title(p.Query), p.Blocks())
	var walk func(Node, int)
	walk = func(n Node, depth int) {
		fmt.Fprintf(&b, "%s%s %s %s rows=%.0f loops=%.0f removed=%.0f blocks=%d %s %s\n", strings.Repeat("  ", depth), n.Type, n.Relation, n.Index,
			n.Rows, n.Loops, n.Removed, n.Hit+n.Read, n.IndexCond, n.Filter)
		for _, child := range n.Plans {
			walk(child, depth+1)
		}
	}
	walk(p.Root, 1)
	return b.String()
}
