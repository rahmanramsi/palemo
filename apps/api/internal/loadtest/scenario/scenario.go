package scenario

import (
	"embed"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/dataset"
)

//go:embed scenarios/*.json
var files embed.FS

type Role struct {
	Active int            `json:"active"`
	Steps  map[string]int `json:"steps"`
}

type Phase struct {
	Name           string  `json:"name"`
	Seconds        int     `json:"seconds"`
	Rate           float64 `json:"rate"`
	Judge          bool    `json:"judge,omitzero"`
	FailFastMS     int     `json:"fail_fast_ms,omitzero"`
	DatabaseDelay  int     `json:"database_delay_ms,omitzero"`
	DatabaseDown   bool    `json:"database_down,omitzero"`
	Uploads        int     `json:"uploads,omitzero"`
	Exports        int     `json:"exports,omitzero"`
	LargeDocuments int     `json:"large_documents,omitzero"`
}

func (p Phase) Duration() time.Duration { return time.Duration(p.Seconds) * time.Second }

type Limits struct {
	ReadP95      float64 `json:"read_p95_ms"`
	WriteP95     float64 `json:"write_p95_ms"`
	P99          float64 `json:"p99_ms"`
	ErrorPercent float64 `json:"error_percent"`
	SignalP95    float64 `json:"signal_p95_ms"`
	TooMany      int     `json:"too_many"`
	MemoryMB     int     `json:"memory_mb"`
	Growth       float64 `json:"growth_percent"`
}

type Leaks struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type Scenario struct {
	Name        string          `json:"-"`
	Description string          `json:"description"`
	Seed        string          `json:"seed"`
	Roles       map[string]Role `json:"roles"`
	Pause       float64         `json:"pause_seconds"`
	WriteEvery  float64         `json:"write_every_seconds"`
	Writes      map[string]int  `json:"writes"`
	OneDivision bool            `json:"one_division,omitzero"`
	Tabs        int             `json:"tabs,omitzero"`
	IdleStreams int             `json:"idle_streams"`
	SlowStreams int             `json:"slow_streams,omitzero"`
	SignIn      bool            `json:"sign_in,omitzero"`
	Leaks       *Leaks          `json:"leaks,omitzero"`
	Phases      []Phase         `json:"phases"`
	Limits      Limits          `json:"limits"`
}

func Names() []string {
	entries, err := fs.ReadDir(files, "scenarios")
	if err != nil {
		panic(err)
	}
	var out []string
	for _, e := range entries {
		out = append(out, strings.TrimSuffix(e.Name(), ".json"))
	}
	return out
}

func Load(name string) (Scenario, error) {
	raw, err := files.ReadFile("scenarios/" + name + ".json")
	if err != nil {
		return Scenario{}, fmt.Errorf("unknown scenario %q, choose one of %s", name, strings.Join(Names(), ", "))
	}
	s := Scenario{Name: name}
	if err := json.Unmarshal(raw, &s, json.RejectUnknownMembers(true)); err != nil {
		return Scenario{}, fmt.Errorf("scenario %s: %w", name, err)
	}
	return s, s.check()
}

func (s Scenario) check() error {
	if len(s.Phases) == 0 || s.Pause <= 0 || s.WriteEvery <= 0 {
		return errors.New("a scenario needs phases, pause_seconds and write_every_seconds")
	}
	for role := range s.Roles {
		if !slices.Contains([]string{dataset.RoleStaff, dataset.RoleSupervisor, dataset.RoleManager, dataset.RoleAdmin}, role) {
			return fmt.Errorf("unknown role %q", role)
		}
	}
	names := map[string]bool{}
	for _, p := range s.Phases {
		if p.Seconds <= 0 || p.Rate <= 0 || names[p.Name] {
			return fmt.Errorf("phase %q needs a unique name, a duration and a rate", p.Name)
		}
		names[p.Name] = true
	}
	return nil
}

func (s Scenario) BreaksDatabase() bool {
	return slices.ContainsFunc(s.Phases, func(p Phase) bool { return p.DatabaseDelay > 0 || p.DatabaseDown })
}

func (s Scenario) Scaled(share, length float64) Scenario {
	s.Roles, s.Phases = maps.Clone(s.Roles), slices.Clone(s.Phases)
	for name, r := range s.Roles {
		r.Active = max(1, int(float64(r.Active)*share))
		s.Roles[name] = r
	}
	s.IdleStreams, s.SlowStreams = int(float64(s.IdleStreams)*share), int(float64(s.SlowStreams)*share)
	for i := range s.Phases {
		s.Phases[i].Seconds = max(5, int(float64(s.Phases[i].Seconds)*length))
	}
	return s
}

func Pick(weights map[string]int, n int) string {
	total := 0
	names := slices.Sorted(maps.Keys(weights))
	for _, name := range names {
		total += weights[name]
	}
	if total == 0 {
		return ""
	}
	n %= total
	for _, name := range names {
		if n < weights[name] {
			return name
		}
		n -= weights[name]
	}
	return ""
}
