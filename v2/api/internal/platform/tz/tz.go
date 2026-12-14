// Package tz resolves organization time zones (tenants.timezone, IANA names)
// to *time.Location with a process-wide cache. The IANA database is embedded
// (time/tzdata) so results do not depend on the host's zoneinfo.
package tz

import (
	"errors"
	"strings"
	"sync"
	"time"
	_ "time/tzdata" // embedded IANA database
)

// Default is the time zone of new tenants (migration 000010 column default).
const Default = "Asia/Jakarta"

// MaxLen is the contract/DB bound of a time zone name.
const MaxLen = 64

// ErrInvalid is returned for names that are not loadable IANA zones.
var ErrInvalid = errors.New("tz: invalid time zone")

var cache sync.Map // name → *time.Location

// Load returns the location for an IANA name. The empty string, "Local"
// (host dependent) and names that time.LoadLocation rejects are invalid.
// Successful lookups are cached.
func Load(name string) (*time.Location, error) {
	if v, ok := cache.Load(name); ok {
		if loc, ok := v.(*time.Location); ok {
			return loc, nil
		}
	}
	if name == "" || name == "Local" || len(name) > MaxLen || strings.TrimSpace(name) != name {
		return nil, ErrInvalid
	}
	loc, err := time.LoadLocation(name)
	if err != nil {
		return nil, ErrInvalid
	}
	cache.Store(name, loc)
	return loc, nil
}

// Valid reports whether name is an accepted organization time zone (use it
// to validate PATCH /tenant `timezone`).
func Valid(name string) bool {
	_, err := Load(name)
	return err == nil
}

// LoadOrDefault returns the location for name, or the Default location when
// name is invalid (a stored value always passed Valid; this is defensive).
func LoadOrDefault(name string) *time.Location {
	if loc, err := Load(name); err == nil {
		return loc
	}
	loc, err := Load(Default)
	if err != nil { // embedded tzdata always has Default
		return time.FixedZone(Default, 7*60*60)
	}
	return loc
}
