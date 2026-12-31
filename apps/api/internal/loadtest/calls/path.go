package calls

import (
	"net/url"
	"strings"

	"github.com/palemo/palemo/api/internal/authz"
)

func To(operation string, values map[string]string, query ...string) Call {
	_, path, _ := strings.Cut(authz.Policies[operation].Pattern, " ")
	for name, value := range values {
		path = strings.ReplaceAll(path, "{"+name+"}", value)
	}
	if path == "" || strings.Contains(path, "{") {
		panic("calls: " + operation + " has no complete path: " + path)
	}
	if len(query) > 0 {
		v := url.Values{}
		for i := 0; i < len(query); i += 2 {
			v.Add(query[i], query[i+1])
		}
		path += "?" + v.Encode()
	}
	return Call{Operation: operation, Path: path}
}

func Lanes(statuses []string, query ...string) []string {
	for _, status := range statuses {
		query = append(query, "status", status)
	}
	return query
}
