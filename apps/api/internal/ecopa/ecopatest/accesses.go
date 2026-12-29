package ecopatest

import (
	"encoding/json"
	"net/http"
	"strconv"
	"time"
)

const OtherAppSlug = "another-app"

type Access struct {
	ID        int64
	User      Identity
	GrantedAt time.Time
	RevokedAt *time.Time
}

func (s *Server) SetAccesses(list []Access) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.accesses = append([]Access(nil), list...)
	for i := range s.accesses {
		if s.accesses[i].ID == 0 {
			s.accesses[i].ID = 1234567890125 + int64(i)
		}
	}
}

func (s *Server) SetAccessesErrorOnPage(page, status int) {
	s.mu.Lock()
	s.accessErrorPage, s.accessErrorCode = page, status
	s.mu.Unlock()
}

func (s *Server) SetAccessesInconsistentMeta(on bool) {
	s.mu.Lock()
	s.accessBadMeta = on
	s.mu.Unlock()
}

func (s *Server) SetAppRestricted(on bool) { s.mu.Lock(); s.unrestricted = !on; s.mu.Unlock() }

func (s *Server) SetUnassignedUsers(subs ...string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.unassignedUsers = map[string]bool{}
	for _, sub := range subs {
		s.unassignedUsers[sub] = true
	}
}

func jsonUserID(sub string) any {
	if _, err := strconv.ParseInt(sub, 10, 64); err == nil && sub != "" && sub[0] != '0' {
		return json.Number(sub)
	}
	return sub
}

func (s *Server) accessJSON(a Access, slug string) map[string]any {
	var revoked any
	if a.RevokedAt != nil {
		revoked = timestamp(*a.RevokedAt)
	}
	return map[string]any{
		"id":      a.ID,
		"user_id": jsonUserID(a.User.Sub),
		"user": map[string]any{
			"id": jsonUserID(a.User.Sub), "name": a.User.Name, "email": a.User.Email,
			"organization": a.User.Organization,
		},
		"app_id":     1234567890123,
		"app_slug":   slug,
		"app_name":   "Palemo",
		"granted_at": timestamp(a.GrantedAt),
		"revoked_at": revoked,
	}
}

func (s *Server) companyAuth(w http.ResponseWriter, r *http.Request) bool {
	s.mu.Lock()
	want, unrestricted := s.o.APIToken, s.unrestricted
	s.mu.Unlock()
	got := bearer(r)
	if got == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Unauthenticated."})
		return false
	}
	if want == "" || got != want || unrestricted {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Forbidden."})
		return false
	}
	return true
}

func (s *Server) handleAppAccesses(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	s.counts.accesses++
	s.mu.Unlock()
	if !s.companyAuth(w, r) {
		return
	}
	slug := r.PathValue("slug")
	s.mu.Lock()
	appSlug := s.o.AppSlug
	errPage, errCode, badMeta := s.accessErrorPage, s.accessErrorCode, s.accessBadMeta
	all := append([]Access(nil), s.accesses...)
	s.mu.Unlock()
	if slug == OtherAppSlug {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "forbidden",
			"message": "The company token is not authorized for this application."})
		return
	}
	if slug != appSlug {
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "Not Found."})
		return
	}
	q := r.URL.Query()
	perPage := atoiDefault(q.Get("per_page"), 200)
	if perPage < 1 {
		perPage = 1
	}
	if perPage > 500 {
		perPage = 500
	}
	page := atoiDefault(q.Get("page"), 1)
	if page < 1 {
		page = 1
	}
	if errPage != 0 && page == errPage {
		writeJSON(w, errCode, map[string]string{"message": http.StatusText(errCode)})
		return
	}
	includeRevoked := q.Get("include_revoked") == "true" || q.Get("include_revoked") == "1"
	list := all[:0:0]
	for _, a := range all {
		if a.RevokedAt == nil || includeRevoked {
			list = append(list, a)
		}
	}
	total := len(list)
	last := (total + perPage - 1) / perPage
	if last == 0 {
		last = 1
	}
	from := (page - 1) * perPage
	data := make([]map[string]any, 0, perPage)
	for i := from; i < total && i < from+perPage; i++ {
		data = append(data, s.accessJSON(list[i], slug))
	}
	metaTotal, metaLast := total, last
	if badMeta && page >= 2 {
		metaTotal, metaLast = total+perPage, last+1
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"data": data,
		"meta": map[string]any{"current_page": page, "last_page": metaLast, "per_page": perPage, "total": metaTotal},
	})
}

func (s *Server) handleUserAccesses(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	s.counts.userAccesses++
	s.mu.Unlock()
	if !s.companyAuth(w, r) {
		return
	}
	id := r.PathValue("id")
	s.mu.Lock()
	slug := s.o.AppSlug
	all := append([]Access(nil), s.accesses...)
	found := s.unassignedUsers[id]
	s.mu.Unlock()
	data := []map[string]any{}
	for _, a := range all {
		if a.User.Sub == id {
			found = true
			if a.RevokedAt != nil {
				continue
			}
			m := s.accessJSON(a, slug)
			m["user"] = nil
			data = append(data, m)
		}
	}
	if !found {
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "Not Found."})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": data})
}

func atoiDefault(s string, d int) int {
	if s == "" {
		return d
	}
	n, err := strconv.Atoi(s)
	if err != nil {
		return d
	}
	return n
}
