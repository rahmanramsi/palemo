
SHELL := /bin/sh
.DEFAULT_GOAL := help

GO        ?= go
GO_TOOL   := $(GO) tool -modfile=tools.mod
BIN       := $(CURDIR)/.bin
REPO_ROOT := $(abspath $(CURDIR)/../..)
MIGRATE_VERSION       := v4.20.1
MIGRATIONS := db/migrations
MIGRATE_DB_DRIVER_BUILD_TAGS := postgres pgx5
WITH_MIGRATION_TIMEOUTS := PGOPTIONS='-c lock_timeout=30s -c statement_timeout=15min'

ENV_FILE ?= $(if $(wildcard .env),.env,.env.example)
WITH_ENV  = set -a; . ./$(ENV_FILE); set +a;

.PHONY: help
help: ## List targets
	@awk 'BEGIN{FS=":.*## "} /^[a-zA-Z0-9_-]+:.*## /{printf "  %-20s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

.PHONY: tools
tools: lint-install $(BIN)/migrate ## Download pinned tools and build helper binaries
	$(GO) mod download -modfile=tools.mod

$(BIN)/migrate: tools.mod
	$(GO) build -modfile=tools.mod -tags '$(MIGRATE_DB_DRIVER_BUILD_TAGS)' \
		-ldflags '-X main.Version=$(MIGRATE_VERSION)' \
		-o $(BIN)/migrate github.com/golang-migrate/migrate/v4/cmd/migrate

.PHONY: lint-install
lint-install: ## Install golangci-lint pinned in ../../scripts/tools.lock into ../../.bin/ (checksum verified)
	@$(REPO_ROOT)/scripts/install-tools.sh golangci-lint

.PHONY: comments
comments: ## Fail on any comment outside the directive allowlist (cmd/commentcheck)
	$(GO) run ./cmd/commentcheck .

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
	$(REPO_ROOT)/.bin/golangci-lint run ./...

VULN_DIR ?= .
.PHONY: vuln
vuln: ## govulncheck against the application module
	$(GO_TOOL) govulncheck -C $(VULN_DIR) ./...

.PHONY: sqlc-vet
sqlc-vet: ## sqlc vet (tenant rules; needs sqlc.yaml)
	$(GO_TOOL) sqlc vet

.PHONY: sqlc-diff
sqlc-diff: ## Fail if generated sqlc code is stale
	@$(GO_TOOL) sqlc diff || { echo "internal/platform/db/q is stale: run make sqlc-generate"; exit 1; }

.PHONY: sqlc-generate
sqlc-generate: ## Regenerate sqlc code
	$(GO_TOOL) sqlc generate

.PHONY: migrations-lint
migrations-lint: ## Lint db/migrations: locks, indexes, tenant isolation, grants, released files
	$(GO) run ./cmd/migrationlint

.PHONY: migrations-release
migrations-release: ## Record the SHA-256 of new migrations in db/migrations.sha256; they can no longer change
	$(GO) run ./cmd/migrationlint -release

.PHONY: migrations-unchanged
migrations-unchanged: ## Fail if a migration of the base branch changed: make migrations-unchanged BASE=origin/main
	@test -n "$(BASE)" || { echo "usage: make migrations-unchanged BASE=<git ref>"; exit 1; }
	@git rev-parse --verify --quiet "$(BASE)^{commit}" > /dev/null || { echo "$(BASE) is not a commit"; exit 1; }
	@if [ -z "$$(git ls-tree "$(BASE)" $(MIGRATIONS))" ]; then echo "$(BASE) has no $(MIGRATIONS)"; exit 0; fi; \
	tmp="$$(mktemp -d)"; trap 'rm -rf "$$tmp"' EXIT; \
	git archive -o "$$tmp/base.tar" "$(BASE)" $(MIGRATIONS) && tar -x -f "$$tmp/base.tar" -C "$$tmp" && \
	$(GO) run ./cmd/migrationlint -base "$$tmp/$(MIGRATIONS)"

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

PACKAGES_BY_DATABASE = $(GO) list -test -f '{{.ImportPath}} {{join .Deps " "}}' ./... | \
	awk '$$1 ~ /\.test$$/ && !/^[^ ]+ \[/ { sub(/\.test$$/, "", $$1); db = / github.com\/palemo\/palemo\/api\/internal\/platform\/testdb( |$$)/ ? "database" : "plain"; print db, $$1 }'
UNREACHABLE_DB := postgres://nobody@127.0.0.1:1/none

.PHONY: test-unit
test-unit: ## go test for every package that does not use the test database
	@packages="$$($(PACKAGES_BY_DATABASE) | sed -n 's/^plain //p')"; \
	test -n "$$packages" || { echo "no package without a database found"; exit 1; }; \
	$(GO) test $$packages

.PHONY: test-static
test-static: ## TestStatic* in packages that use the test database; these tests may not need it
	@packages="$$($(PACKAGES_BY_DATABASE) | sed -n 's/^database //p')"; \
	test -n "$$packages" || { echo "no package with a database found"; exit 1; }; \
	out="$$(mktemp)"; trap 'rm -f "$$out"' EXIT; \
	TEST_DB_OWNER_URL=$(UNREACHABLE_DB) TEST_DB_APP_URL=$(UNREACHABLE_DB) \
		$(GO) test -v -run '^TestStatic' $$packages > "$$out" 2>&1 || { grep -vE 'no tests to run|^(PASS|ok) ' "$$out"; exit 1; }; \
	grep -E '^--- ' "$$out" || { echo "no TestStatic test ran"; exit 1; }

TEST_PACKAGES ?= ./...
TEST_ARGS ?=
.PHONY: test
test: ## go test -race (security tests use Postgres from compose.yaml); narrow with TEST_PACKAGES and TEST_ARGS
	$(GO) test -race -timeout 20m $(TEST_ARGS) $(TEST_PACKAGES)

FUZZTIME ?= 20s
.PHONY: fuzz
fuzz: ## Run FuzzDecodeJSON for $(FUZZTIME)
	$(GO) test -run '^$$' -fuzz FuzzDecodeJSON -fuzztime $(FUZZTIME) ./internal/platform/httpx

.PHONY: fuzz-cursor
fuzz-cursor: ## Run FuzzDecodeCursor for $(FUZZTIME)
	$(GO) test -run '^$$' -fuzz FuzzDecodeCursor -fuzztime $(FUZZTIME) ./internal/platform/pagination

.PHONY: check
check: comments fmt-check vet lint vuln sqlc-vet sqlc-diff migrations-lint openapi-validate openapi-lint openapi-breaking openapi-diff test test-devlogin ## Local CI: everything above

.PHONY: build-check
build-check: ## Compile the API with and without the devlogin tag, without keeping the binary
	$(GO) build -trimpath -o /dev/null ./cmd/api
	$(GO) build -trimpath -tags devlogin -o /dev/null ./cmd/api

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
		'package handlers' 'import (' '"context"' '"github.com/palemo/palemo/api/internal/api/gen"' ')'; \
	awk '/^type StrictServerInterface interface/{f=1;next} f&&/^}/{f=0} \
		f&&/^\t[A-Z][A-Za-z]*\(ctx context.Context, request /{ match($$0,/^\t[A-Za-z]+/); n=substr($$0,2,RLENGTH-1); \
		printf "func (Unimplemented) %s(context.Context, gen.%sRequestObject) (gen.%sResponseObject, error) {\n\treturn nil, notImplemented(\"%s\")\n}\n\n", n, n, n, n }' \
		$(OAPI_OUT); } | gofmt > $(HANDLERS_FALLBACK)

.PHONY: handlers-fallback-diff
handlers-fallback-diff: ## Fail if the 501 fallback is stale relative to gen.StrictServerInterface
	@tmp="$$(mktemp)"; trap 'rm -f "$$tmp"' EXIT; \
	$(MAKE) --no-print-directory handlers-fallback HANDLERS_FALLBACK="$$tmp" && \
	cmp -s "$$tmp" $(HANDLERS_FALLBACK) || { echo "$(HANDLERS_FALLBACK) is stale: run make handlers-fallback"; exit 1; }

.PHONY: load-data load-run load-budgets load-report load-env
load-data: ## Load test: build the synthetic data set (ARGS=...)
	$(GO) run ./cmd/loadtest data $(ARGS)
load-run: ## Load test: run one scenario on a quiet machine: make load-run S=NAME
	@test -n "$(S)" || { echo "usage: make load-run S=<scenario>"; exit 1; }
	$(GO) run ./cmd/loadtest run -scenario $(S) $(ARGS)
load-budgets: ## Load test: check query plans and response sizes on the target data
	$(GO) run ./cmd/loadtest budgets $(ARGS)
load-report: ## Load test: summarise results
	$(GO) run ./cmd/loadtest report $(ARGS)
load-env: ## Load test: create or delete the test container: make load-env ARGS=up|down
	$(GO) run ./cmd/loadtest env $(ARGS)

.PHONY: db-up
db-up: ## Start Postgres 18 (compose project palemo_v2, port 55432)
	docker compose -f compose.yaml up -d --wait

.PHONY: db-create
db-create: ## Create an empty database in the running Postgres; refuses an existing name: make db-create DB=palemo_dev
	@test -n "$(DB)" || { echo "usage: make db-create DB=<name>"; exit 1; }
	@./scripts/db-create.sh "$(DB)"

.PHONY: migrate-up
migrate-up: $(BIN)/migrate ## Apply all pending migrations
	@$(WITH_ENV) $(WITH_MIGRATION_TIMEOUTS) $(BIN)/migrate -path $(MIGRATIONS) -database "$$MIGRATE_DATABASE_URL" up

.PHONY: migrate-down
migrate-down: $(BIN)/migrate ## Roll back N migrations (default 1): make migrate-down N=1
	@$(WITH_ENV) $(WITH_MIGRATION_TIMEOUTS) $(BIN)/migrate -path $(MIGRATIONS) -database "$$MIGRATE_DATABASE_URL" down $(or $(N),1)

.PHONY: migrate-version
migrate-version: $(BIN)/migrate ## Show current migration version / dirty flag
	@$(WITH_ENV) $(WITH_MIGRATION_TIMEOUTS) $(BIN)/migrate -path $(MIGRATIONS) -database "$$MIGRATE_DATABASE_URL" version

.PHONY: migrate-force
migrate-force: $(BIN)/migrate ## Clear dirty state after manual repair: make migrate-force V=<version>
	@test -n "$(V)" || { echo "usage: make migrate-force V=<version>"; exit 1; }
	@$(WITH_ENV) $(WITH_MIGRATION_TIMEOUTS) $(BIN)/migrate -path $(MIGRATIONS) -database "$$MIGRATE_DATABASE_URL" force $(V)

.PHONY: test-devlogin
test-devlogin: ## Security tests with the devlogin tag (dev login 404 outside APP_ENV=development)
	$(GO) test -race -count=1 -timeout 20m -tags devlogin $(TEST_ARGS) ./internal/server/... ./internal/auth/...

.PHONY: test-security
test-security: ## Core security tests only (internal/securitytest + internal/server), untagged and tagged
	$(GO) test -race -count=1 ./internal/securitytest/... ./internal/server/...
	$(MAKE) test-devlogin

RLS_BENCH_OUT ?= $(CURDIR)/rls-overhead.md
.PHONY: rls-bench
rls-bench: ## Measure RLS overhead (p50/p95 + EXPLAIN ANALYZE) into $(RLS_BENCH_OUT)
	RLS_BENCH=1 RLS_BENCH_OUT=$(RLS_BENCH_OUT) $(GO) test -count=1 -timeout 15m -run '^TestRLSOverhead$$' -v ./internal/securitytest
