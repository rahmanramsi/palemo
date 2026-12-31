FROM --platform=$BUILDPLATFORM oven/bun:1.4.4-debian@sha256:93d5032fe06d163427822dc1598f420363759bb18155c9cc90eb1be05a64a19e AS web-dependencies
WORKDIR /src/web
COPY apps/web/package.json apps/web/bun.lock ./
RUN bun install --frozen-lockfile

FROM web-dependencies AS web
COPY apps/web ./
RUN bun run build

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

FROM postgres:18.7-trixie@sha256:6ffe8a1f493d046f17c6ba72238347d9b9c63bf90d1dd385ecee394942eaf8bc AS database
RUN apt-get purge -y --auto-remove gnupg dirmngr && rm -rf /var/lib/apt/lists/* /usr/local/bin/gosu
COPY --chmod=0755 apps/api/deploy/production/run-as-user.sh /usr/local/bin/gosu
COPY --chmod=0755 apps/api/deploy/postgres/initdb/01-roles.sh /docker-entrypoint-initdb.d/01-roles.sh
COPY --chmod=0755 apps/api/deploy/production/restore-database.sh /usr/local/bin/palemo-restore-database
COPY --chmod=0755 apps/api/deploy/production/object-store-certificate.sh /usr/local/bin/palemo-object-store-certificate

FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e AS palemo
RUN apk upgrade --no-cache
COPY --from=api /usr/local/go/lib/time/zoneinfo.zip /usr/local/share/zoneinfo.zip
COPY --from=api /out/palemo-api /out/migrate /usr/local/bin/
COPY apps/api/db/migrations /app/migrations
COPY --from=web /src/web/dist /app/web
ENV APP_ENV=production \
	HTTP_ADDR=0.0.0.0:8081 \
	WEB_DIST_DIR=/app/web \
	ZONEINFO=/usr/local/share/zoneinfo.zip
WORKDIR /app
USER 65532:65532
EXPOSE 8081
CMD ["palemo-api"]
