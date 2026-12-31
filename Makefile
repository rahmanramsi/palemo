SHELL := /bin/bash
.DEFAULT_GOAL := help
BUN ?= $(if $(wildcard .bin/bun),$(CURDIR)/.bin/bun,bun)
export BUN
export PATH := $(CURDIR)/.bin:$(PATH)

.PHONY: help
help:
	@awk 'BEGIN{FS=":.*## "} /^[a-zA-Z0-9_-]+:.*## /{printf "  %-15s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

.PHONY: tools
tools:
	@scripts/install-tools.sh

.PHONY: install
install: tools ## Pasang dependensi web, journey, dan Go serta perkakas yang dipin
	cd apps/web && $(BUN) install --frozen-lockfile
	cd journeys && $(BUN) install --frozen-lockfile
	scripts/checks/go-cache.sh

.PHONY: check-fast
check-fast: tools ## Sebelum commit: semua pemeriksaan tanpa Docker dan database (ONLY="nama ..." untuk sebagian)
	@$(BUN) scripts/checks/run.ts $(ONLY)

.PHONY: check-web
check-web: ## Build production web dan anggaran bundel
	@scripts/checks/web.sh

.PHONY: check-supply
check-supply: tools ## Celah dependensi, lisensi, rahasia di riwayat, dan pengecualian; butuh jaringan
	@scripts/checks/supply.sh $(ONLY)

.PHONY: check-api
check-api: ## Tes Go dengan race, dengan dan tanpa tag devlogin; butuh Postgres
	@scripts/checks/api.sh

.PHONY: check
check: ## Sebelum push: check-fast, check-web, check-supply, check-api
	@$(MAKE) --no-print-directory check-fast
	@$(MAKE) --no-print-directory check-web
	@$(MAKE) --no-print-directory check-supply
	@$(MAKE) --no-print-directory check-api

.PHONY: check-image
check-image: ## Bangun dan pindai image, lalu naikkan Compose production dari volume kosong; butuh Docker
	@scripts/install-tools.sh trivy docker-compose
	@scripts/checks/image.sh

.PHONY: check-red
check-red: tools ## Buktikan tiap pagar menangkap cacat buatan (ONLY="nama ..." untuk sebagian)
	@$(BUN) scripts/checks/red.ts $(ONLY)

.PHONY: hooks-install
hooks-install: ## Pasang hook git: check-fast sebelum commit, check sebelum push
	@scripts/hooks.sh install

.PHONY: hooks-remove
hooks-remove: ## Lepas hook git yang dipasang hooks-install
	@scripts/hooks.sh remove

.PHONY: load-data load-run load-budgets load-report load-env
load-data load-run load-budgets load-report load-env: ## Uji beban, manual di mesin yang sepi (lihat docs/reference/load-tests.md)
	@$(MAKE) --no-print-directory -C apps/api $@ S="$(S)" ARGS="$(ARGS)"
