FROM --platform=$BUILDPLATFORM oven/bun:1.4.4-debian@sha256:93d5032fe06d163427822dc1598f420363759bb18155c9cc90eb1be05a64a19e AS web-dependencies
WORKDIR /src/web
COPY apps/web/package.json apps/web/bun.lock ./
RUN bun install --frozen-lockfile

FROM web-dependencies AS web
COPY apps/web ./
RUN bun run build

FROM web-dependencies AS document-editor
RUN apt-get update \
	&& apt-get install --yes --no-install-recommends brotli ca-certificates git \
	&& rm -rf /var/lib/apt/lists/*
COPY apps/web/scripts/canvas-editor ./scripts/canvas-editor
RUN --mount=type=secret,id=canvas_editor_token,required=true \
	CANVAS_EDITOR_TOKEN_FILE=/run/secrets/canvas_editor_token \
	./scripts/canvas-editor/install.sh /out/canvas-editor

FROM --platform=$BUILDPLATFORM golang:1.27.5-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS api
ARG TARGETOS
ARG TARGETARCH
ENV CGO_ENABLED=0 GOTOOLCHAIN=local
WORKDIR /src/api
COPY apps/api ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
	GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -o /out/palemo-api ./cmd/api
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
	GOOS=$TARGETOS GOARCH=$TARGETARCH go build -modfile=tools.mod -trimpath -tags 'postgres pgx5' \
	-o /out/migrate github.com/golang-migrate/migrate/v4/cmd/migrate

FROM postgres:18.6-trixie@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42 AS database
COPY --chmod=0755 apps/api/deploy/postgres/initdb/01-roles.sh /docker-entrypoint-initdb.d/01-roles.sh
COPY --chmod=0755 apps/api/deploy/production/restore-database.sh /usr/local/bin/palemo-restore-database
COPY --chmod=0755 apps/api/deploy/production/object-store-certificate.sh /usr/local/bin/palemo-object-store-certificate

FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e AS palemo
COPY --from=api /usr/local/go/lib/time/zoneinfo.zip /usr/local/share/zoneinfo.zip
COPY --from=api /out/palemo-api /out/migrate /usr/local/bin/
COPY apps/api/db/migrations /app/migrations
COPY --from=web /src/web/dist /app/web
COPY --from=document-editor /out/canvas-editor /app/canvas-editor
ENV APP_ENV=production \
	HTTP_ADDR=0.0.0.0:8081 \
	WEB_DIST_DIR=/app/web \
	PALEMO_CANVAS_EDITOR_DIR=/app/canvas-editor \
	ZONEINFO=/usr/local/share/zoneinfo.zip
WORKDIR /app
USER 65532:65532
EXPOSE 8081
CMD ["palemo-api"]
