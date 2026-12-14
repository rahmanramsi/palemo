// Package securitytest holds the core database security tests (PLAN §7):
// runtime-role privileges, RLS coverage, cross-tenant isolation, composite
// foreign keys, critical CHECKs and append-only audit. Every test runs in its
// own cloned database (internal/platform/testdb) as the runtime role, so RLS
// is enforced exactly as in production. There is no non-test code here.
package securitytest
