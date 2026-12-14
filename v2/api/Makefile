# Palemo v2 API — local CI and dev tasks. Run `make help`.
#
# Tools are pinned with `tool` directives in tools.mod (a separate modfile so
# tool dependencies never enter the application's go.mod/go.sum) and run via
# `go tool -modfile=tools.mod <name>`. golangci-lint is a pinned release binary
# in .bin/ (upstream discourages go install / go tool for it).

SHELL := /bin/sh
.DEFAULT_GOAL := help

GO        ?= go
GO_TOOL   := $(GO) tool -modfile=tools.mod
BIN       := $(CURDIR)/.bin
GOLANGCI_LINT_VERSION := 2.16.0
MIGRATE_VERSION       := v4.20.1
MIGRATIONS := db/migrations

# Env for run/migrate targets: .env when present, else the dev defaults.
ENV_FILE ?= $(if $(wildcard .env),.env,.env.example)
WITH_ENV  = set -a; . ./$(ENV_FILE); set +a;

.PHONY: help
help: ## List targets
	@awk 'BEGIN{FS=":.*## "} /^[a-zA-Z0-9_-]+:.*## /{printf "  %-16s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

## ---- tools ----------------------------------------------------------------

.PHONY: tools
tools: lint-install $(BIN)/migrate ## Download pinned tools and build helper binaries
	$(GO) mod download -modfile=tools.mod

# The upstream migrate CLI selects DB drivers with build tags, which `go tool`
# cannot pass, so it is built from the version pinned in tools.mod.
# Tags: postgres (postgres:// URLs, lib/pq) and pgx5 (pgx5:// URLs).
$(BIN)/migrate: tools.mod
	$(GO) build -modfile=tools.mod -tags 'postgres pgx5' \
		-ldflags '-X main.Version=$(MIGRATE_VERSION)' \
		-o $(BIN)/migrate github.com/golang-migrate/migrate/v4/cmd/migrate

.PHONY: lint-install
lint-install: ## Install golangci-lint pinned binary into .bin/ (checksum verified)
	@GOLANGCI_LINT_VERSION=$(GOLANGCI_LINT_VERSION) BIN_DIR=$(BIN) ./scripts/install-golangci-lint.sh

## ---- checks ---------------------------------------------------------------

.PHONY: fmt-check
fmt-check: ## Fail if any Go file is not gofmt-formatted
	@out="$$(gofmt -l $$(find . -name '*.go' -not -path './.bin/*'))"; \
	if [ -n "$$out" ]; then echo "gofmt needed:"; echo "$$out"; exit 1; fi

.PHONY: vet
vet: ## go vet
	$(GO) vet ./...

.PHONY: staticcheck
staticcheck: ## staticcheck (also run inside golangci-lint)
	$(GO_TOOL) staticcheck ./...

.PHONY: lint
lint: lint-install ## golangci-lint (pinned binary)
	$(BIN)/golangci-lint run ./...

.PHONY: vuln
vuln: ## govulncheck against the application module
	$(GO_TOOL) govulncheck ./...

.PHONY: sqlc-vet
sqlc-vet: ## sqlc vet (tenant rules; needs sqlc.yaml)
	$(GO_TOOL) sqlc vet

.PHONY: sqlc-diff
sqlc-diff: ## Fail if generated sqlc code is stale
	$(GO_TOOL) sqlc diff

.PHONY: sqlc-generate
sqlc-generate: ## Regenerate sqlc code
	$(GO_TOOL) sqlc generate

.PHONY: openapi-validate
openapi-validate: ## Validate openapi.yaml (kin-openapi)
	$(GO_TOOL) validate openapi.yaml

OAPI_BASELINE := api-contract/openapi.baseline.yaml
VACUUM_RULESET := api-contract/vacuum-ruleset.yaml

.PHONY: openapi-lint
openapi-lint: ## Lint openapi.yaml with vacuum (api-contract/vacuum-ruleset.yaml); fails on errors, prints warning count
	@out="$$(mktemp)"; trap 'rm -f "$$out"' EXIT; \
	$(GO_TOOL) vacuum lint -b -q --no-update-check -r $(VACUUM_RULESET) -d -n error openapi.yaml > "$$out" 2>&1; rc=$$?; \
	grep -E 'Passed with|Failed with|Unable to' "$$out" | sed 's/^ *| *//'; \
	if [ $$rc -ne 0 ]; then grep -B2 -A1 '✗' "$$out"; fi; exit $$rc

.PHONY: openapi-breaking
openapi-breaking: ## Fail on breaking changes vs api-contract/openapi.baseline.yaml (oasdiff, ERR level)
	$(GO_TOOL) oasdiff breaking --fail-on ERR $(OAPI_BASELINE) openapi.yaml

.PHONY: openapi-baseline
openapi-baseline: ## Accept the current contract as the new breaking-change baseline (see README)
	cp openapi.yaml $(OAPI_BASELINE)

OAPI_OUT := internal/api/gen/api.gen.go

.PHONY: openapi-generate
openapi-generate: ## Regenerate internal/api/gen from openapi.yaml (oapi-codegen.yaml)
	$(GO_TOOL) oapi-codegen -config oapi-codegen.yaml openapi.yaml

.PHONY: openapi-diff
openapi-diff: ## Fail if internal/api/gen is stale relative to openapi.yaml
	@tmp="$$(mktemp -d)"; trap 'rm -rf "$$tmp"' EXIT; \
	sed 's|^output:.*|output: '"$$tmp"'/api.gen.go|' oapi-codegen.yaml > "$$tmp/cfg.yaml" && \
	$(GO_TOOL) oapi-codegen -config "$$tmp/cfg.yaml" openapi.yaml && \
	cmp -s "$$tmp/api.gen.go" $(OAPI_OUT) || { echo "$(OAPI_OUT) is stale: run make openapi-generate"; exit 1; }

.PHONY: generate
generate: sqlc-generate openapi-generate handlers-fallback ## Regenerate all generated code

.PHONY: test
# Security tests clone a migrated template database per test and connect as
# the runtime role (RLS active); see internal/platform/testdb. Defaults point
# at compose.yaml (127.0.0.1:55432). Override with TEST_DB_OWNER_URL /
# TEST_DB_APP_URL; TEST_DB_SKIP_UNAVAILABLE=1 skips instead of failing.
test: ## go test -race (security tests use Postgres from compose.yaml)
	$(GO) test -race ./...

# Fuzz the JSON decoder locally (seeds run in `make test`). FUZZTIME=20s by default.
FUZZTIME ?= 20s
.PHONY: fuzz
fuzz: ## Run FuzzDecodeJSON for $(FUZZTIME)
	$(GO) test -run '^$$' -fuzz FuzzDecodeJSON -fuzztime $(FUZZTIME) ./internal/platform/httpx

.PHONY: fuzz-cursor
fuzz-cursor: ## Run FuzzDecodeCursor for $(FUZZTIME)
	$(GO) test -run '^$$' -fuzz FuzzDecodeCursor -fuzztime $(FUZZTIME) ./internal/platform/pagination

.PHONY: check
check: fmt-check vet lint vuln sqlc-vet sqlc-diff openapi-validate openapi-lint openapi-breaking openapi-diff test test-devlogin ## Local CI: everything above

## ---- run / build ------------------------------------------------------------

.PHONY: build
build: ## Build bin/api for production (no dev login code: built without the devlogin tag)
	$(GO) build -trimpath -o bin/api ./cmd/api

.PHONY: run
run: ## Run the API with dev login compiled in (-tags devlogin; enabled only when APP_ENV=development)
	$(WITH_ENV) $(GO) run -tags devlogin ./cmd/api

.PHONY: seed-dev
seed-dev: ## Idempotent dev fixture as the owner role: tenant + admin/manager/supervisor/staff@palemo.test + Operations check-in KPIs
	@$(WITH_ENV) $(GO) run ./internal/auth/devseed

HANDLERS_FALLBACK := internal/api/handlers/unimplemented_gen.go

.PHONY: handlers-fallback
handlers-fallback: ## Regenerate the 501 fallback (handlers.Unimplemented) from gen.StrictServerInterface
	@{ printf '%s\n\n%s\n\n%s\n\t%s\n\n\t%s\n%s\n\n' \
		'// Code generated from gen.StrictServerInterface by `make handlers-fallback`. DO NOT EDIT.' \
		'package handlers' 'import (' '"context"' '"github.com/palemo/palemo/v2/api/internal/api/gen"' ')'; \
	awk '/^type StrictServerInterface interface/{f=1;next} f&&/^}/{f=0} \
		f&&/^\t[A-Z][A-Za-z]*\(ctx context.Context, request /{ match($$0,/^\t[A-Za-z]+/); n=substr($$0,2,RLENGTH-1); \
		printf "func (Unimplemented) %s(context.Context, gen.%sRequestObject) (gen.%sResponseObject, error) {\n\treturn nil, notImplemented(\"%s\")\n}\n\n", n, n, n, n }' \
		$(OAPI_OUT); } | gofmt > $(HANDLERS_FALLBACK)

.PHONY: db-up
db-up: ## Start Postgres 18 (compose project palemo_v2, port 55432)
	docker compose -f compose.yaml up -d --wait

## ---- migrations (owner role: MIGRATE_DATABASE_URL) -------------------------

.PHONY: migrate-up
migrate-up: $(BIN)/migrate ## Apply all pending migrations
	@$(WITH_ENV) $(BIN)/migrate -path $(MIGRATIONS) -database "$$MIGRATE_DATABASE_URL" up

.PHONY: migrate-down
migrate-down: $(BIN)/migrate ## Roll back N migrations (default 1): make migrate-down N=1
	@$(WITH_ENV) $(BIN)/migrate -path $(MIGRATIONS) -database "$$MIGRATE_DATABASE_URL" down $(or $(N),1)

.PHONY: migrate-version
migrate-version: $(BIN)/migrate ## Show current migration version / dirty flag
	@$(WITH_ENV) $(BIN)/migrate -path $(MIGRATIONS) -database "$$MIGRATE_DATABASE_URL" version

.PHONY: migrate-force
migrate-force: $(BIN)/migrate ## Clear dirty state after manual repair: make migrate-force V=<version>
	@test -n "$(V)" || { echo "usage: make migrate-force V=<version>"; exit 1; }
	@$(WITH_ENV) $(BIN)/migrate -path $(MIGRATIONS) -database "$$MIGRATE_DATABASE_URL" force $(V)

## ---- security guards (tests stage) ----------------------------------------

.PHONY: test-devlogin
test-devlogin: ## Security tests with the devlogin tag (dev login 404 outside APP_ENV=development)
	$(GO) test -race -count=1 -tags devlogin ./internal/server/... ./internal/auth/...

.PHONY: test-security
test-security: ## Core security tests only (internal/securitytest + internal/server), untagged and tagged
	$(GO) test -race -count=1 ./internal/securitytest/... ./internal/server/...
	$(MAKE) test-devlogin

# RLS overhead report (PLAN §6 row 1). Seeds 2 tenants x 50k tasks in a
# throwaway clone and writes Markdown to RLS_BENCH_OUT.
RLS_BENCH_OUT ?= $(CURDIR)/rls-overhead.md
.PHONY: rls-bench
rls-bench: ## Measure RLS overhead (p50/p95 + EXPLAIN ANALYZE) into $(RLS_BENCH_OUT)
	RLS_BENCH=1 RLS_BENCH_OUT=$(RLS_BENCH_OUT) $(GO) test -count=1 -timeout 15m -run '^TestRLSOverhead$$' -v ./internal/securitytest
