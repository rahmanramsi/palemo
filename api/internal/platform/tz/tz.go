package tz

import (
	"errors"
	"strings"
	"sync"
	"time"
	_ "time/tzdata"
)

const Default = "Asia/Jakarta"

const MaxLen = 64

const hostDependentLocal = "Local"

const jakartaUTCOffsetSeconds = 7 * 60 * 60

var ErrInvalid = errors.New("tz: invalid time zone")

var locationByName sync.Map

func Load(name string) (*time.Location, error) {
	if v, ok := locationByName.Load(name); ok {
		if loc, ok := v.(*time.Location); ok {
			return loc, nil
		}
	}
	if name == "" || name == hostDependentLocal || len(name) > MaxLen || strings.TrimSpace(name) != name {
		return nil, ErrInvalid
	}
	loc, err := time.LoadLocation(name)
	if err != nil {
		return nil, ErrInvalid
	}
	locationByName.Store(name, loc)
	return loc, nil
}

func Valid(name string) bool {
	_, err := Load(name)
	return err == nil
}

func LoadOrDefault(name string) *time.Location {
	if loc, err := Load(name); err == nil {
		return loc
	}
	loc, err := Load(Default)
	if err != nil {
		return time.FixedZone(Default, jakartaUTCOffsetSeconds)
	}
	return loc
}
