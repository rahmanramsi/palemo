import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { repoFiles, root } from "./files";

type Case = {
  name: string;
  command: string[];
  env?: Record<string, string>;
  expect: RegExp;
  control?: boolean;
  database?: boolean;
  break: (copy: Copy) => void;
};

class Copy {
  constructor(readonly path: string) {}
  read = (file: string) => readFileSync(join(this.path, file), "utf8");
  write = (file: string, text: string) => {
    mkdirSync(dirname(join(this.path, file)), { recursive: true });
    writeFileSync(join(this.path, file), text);
  };
  replace = (file: string, from: string | RegExp, to: string) => {
    const before = this.read(file);
    const after = before.replace(from, to);
    if (after === before) throw new Error(`the defect did not change ${file}`);
    this.write(file, after);
  };
  append = (file: string, text: string) => this.write(file, this.read(file) + text);
}

const bun = process.execPath;
const fast = (...names: string[]) => [bun, "scripts/checks/run.ts", ...names];
const findings = (...args: string[]) => [bun, "scripts/checks/findings.ts", ...args];
const workflow = ".github/workflows/check.yml";
const contract = "apps/api/openapi.yaml";
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const osvReport = JSON.stringify({
  results: [
    {
      packages: [
        {
          package: { name: "left", version: "1.0.0", ecosystem: "npm" },
          groups: [{ ids: ["GHSA-red-proof"], max_severity: "7.5" }],
        },
      ],
    },
  ],
});
const cleanOsvReport = JSON.stringify({
  results: [{ packages: [{ package: { name: "left", version: "1.0.0", ecosystem: "npm" } }] }],
});
const trivyReport = (changes: object = {}) =>
  JSON.stringify({
    Results: [
      {
        Target: "sample",
        Vulnerabilities: [
          {
            VulnerabilityID: "CVE-0000-0001",
            PkgName: "left",
            InstalledVersion: "1",
            Severity: "HIGH",
            ...changes,
          },
        ],
      },
    ],
  });
const imageException = () => exception({ tool: "trivy", id: "CVE-0000-0001" });
const every = (...parts: string[]) =>
  new RegExp(
    parts.map((part) => `(?=[\\s\\S]*${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`).join(""),
  );
const production = "compose.production.yaml";
const exception = (changes: object) =>
  JSON.stringify([
    {
      tool: "osv",
      scope: "sample",
      id: "GHSA-red-proof",
      packages: ["left"],
      reason: "Contoh alasan yang cukup panjang untuk uji.",
      expires: day(30),
      ...changes,
    },
  ]);
const fakeToken = () => ["gh", "p_", "aB3dE5fG7hJ9kL1mN2pQ4rS6tU8vW0xY2zA4"].join("");
const randomKey = () => randomBytes(32).toString("base64");
const randomHex = () => randomBytes(32).toString("hex");
const firstOperation = /operationId: getLivez/;

const cases: Case[] = [
  {
    name: "api:comments",
    command: fast("api:comments"),
    expect: /comment not allowed/,
    break: (c) => c.append("apps/api/cmd/api/main.go", "\n// catatan\n"),
  },
  {
    name: "api:fmt",
    command: fast("api:fmt"),
    expect: /gofmt needed/,
    break: (c) => c.write("apps/api/internal/audit/red.go", "package audit\n\nvar  Red = 1\n"),
  },
  {
    name: "api:vet",
    command: fast("api:vet"),
    expect: /self-assignment/,
    break: (c) =>
      c.write(
        "apps/api/internal/audit/red.go",
        "package audit\n\nfunc Red(a int) int {\n\ta = a\n\treturn a\n}\n",
      ),
  },
  {
    name: "api:lint",
    command: fast("api:lint"),
    expect: /unused/,
    break: (c) => c.write("apps/api/internal/audit/red.go", "package audit\n\nfunc red() {}\n"),
  },
  {
    name: "api:sqlc-vet",
    command: fast("api:sqlc-vet"),
    expect: /tenant-where/,
    break: (c) =>
      c.write(
        "apps/api/db/queries/red.sql",
        "-- name: RedTasks :many\nSELECT id FROM tasks WHERE id = $1;\n",
      ),
  },
  {
    name: "api:sqlc-diff",
    command: fast("api:sqlc-diff"),
    expect: /db\/q is stale/,
    break: (c) =>
      c.write(
        "apps/api/db/queries/red.sql",
        "-- name: RedTasks :many\nSELECT id FROM tasks WHERE tenant_id = $1;\n",
      ),
  },
  {
    name: "api:migrations-lint",
    command: fast("api:migrations-lint"),
    expect: /999999_red\.up\.sql.*row level security/is,
    break: (c) => {
      c.write(
        "apps/api/db/migrations/999999_red.up.sql",
        "CREATE TABLE red (id uuid PRIMARY KEY, tenant_id uuid NOT NULL);\n",
      );
      c.write("apps/api/db/migrations/999999_red.down.sql", "DROP TABLE red;\n");
    },
  },
  {
    name: "api:migrations-released",
    command: fast("api:migrations-lint"),
    expect: /000101_baseline\.up\.sql/,
    break: (c) => c.append("apps/api/db/migrations/000101_baseline.up.sql", "\n"),
  },
  {
    name: "api:migrations-unchanged",
    command: ["make", "-C", "apps/api", "migrations-unchanged", "BASE=HEAD"],
    expect: /000101_baseline\.up\.sql.*base branch/s,
    break: (c) => c.append("apps/api/db/migrations/000101_baseline.up.sql", "\n"),
  },
  {
    name: "api:openapi-validate",
    command: fast("api:openapi-validate"),
    expect: /=== api:openapi-validate/,
    break: (c) => c.replace(contract, /^openapi: .*$/m, "openapi: salah"),
  },
  {
    name: "api:openapi-lint",
    command: fast("api:openapi-lint"),
    expect: /Bad_getLivez|camel/i,
    break: (c) => c.replace(contract, firstOperation, "operationId: Bad_getLivez"),
  },
  {
    name: "api:openapi-breaking",
    command: fast("api:openapi-breaking"),
    expect: /api-path-removed/,
    break: (c) => c.replace(contract, /^ {2}\/livez:$/m, "  /livez2:"),
  },
  {
    name: "api:openapi-diff",
    command: fast("api:openapi-diff"),
    expect: /is stale/,
    break: (c) => c.replace(contract, firstOperation, "operationId: getAlive"),
  },
  {
    name: "api:handlers-fallback-diff",
    command: fast("api:handlers-fallback-diff"),
    expect: /is stale/,
    break: (c) => c.append("apps/api/internal/api/handlers/unimplemented_gen.go", "\n"),
  },
  {
    name: "api:build",
    command: fast("api:build"),
    expect: /undefined: missing/,
    break: (c) => c.write("apps/api/cmd/api/red.go", "package main\n\nvar _ = missing\n"),
  },
  {
    name: "api:test-unit",
    command: fast("api:test-unit"),
    expect: /TestRedProof/,
    break: (c) =>
      c.write(
        "apps/api/internal/authz/red_test.go",
        'package authz\n\nimport "testing"\n\nfunc TestRedProof(t *testing.T) { t.Fatal("red") }\n',
      ),
  },
  {
    name: "api:test-static",
    command: fast("api:test-static"),
    expect: /TestStaticRedProof/,
    break: (c) =>
      c.write(
        "apps/api/internal/server/red_test.go",
        'package server\n\nimport "testing"\n\nfunc TestStaticRedProof(t *testing.T) { t.Fatal("red") }\n',
      ),
  },
  {
    name: "api:permission-matrix",
    command: fast("api:test-static"),
    expect:
      /TestStaticPermissionMatrixCatalog[\s\S]*getLivez|getLivez[\s\S]*TestStaticPermissionMatrixCatalog/,
    break: (c) =>
      c.replace(
        "apps/api/internal/server/security_matrix_cases_test.go",
        /^\t+"getLivez": .*\n/m,
        "",
      ),
  },
  {
    name: "api:query-budget",
    command: fast("api:test-static"),
    expect: /addTaskFollower/,
    break: (c) =>
      c.replace(
        "apps/api/internal/loadtest/budget/budgets.json",
        /^ *"addTaskFollower": .*\n/m,
        "",
      ),
  },
  {
    name: "api:vuln",
    command: ["make", "-C", "apps/api", "vuln", "VULN_DIR=../../red"],
    expect: /GO-2021-0113/,
    control: false,
    break: (c) => {
      c.write(
        "red/go.mod",
        "module example.com/red\n\ngo 1.27\n\nrequire golang.org/x/text v0.3.5\n",
      );
      c.write(
        "red/main.go",
        'package main\n\nimport "golang.org/x/text/language"\n\nfunc main() { _, _ = language.Parse("id") }\n',
      );
      c.write(
        "red/go.sum",
        [
          "golang.org/x/text v0.3.5 h1:i6eZZ+zk0SOf0xgBpEpPD18qWcJda6q1sxt3S0kzyUQ=",
          "golang.org/x/text v0.3.5/go.mod h1:5Zoc/QRtKVWzQhOtBMvqHzDpF6irO9z98xDceosuGiQ=",
          "",
        ].join("\n"),
      );
    },
  },
  {
    name: "web:typecheck",
    command: fast("web:typecheck"),
    expect: /TS2322/,
    break: (c) => c.write("apps/web/src/red.ts", 'export const red: number = "merah";\n'),
  },
  {
    name: "web:lint",
    command: fast("web:lint"),
    expect: /is banned|dangerouslySetInnerHTML/,
    break: (c) =>
      c.write(
        "apps/web/src/red.tsx",
        'export const Red = () => <p dangerouslySetInnerHTML={{ __html: "x" }} />;\n',
      ),
  },
  {
    name: "web:format",
    command: fast("web:format"),
    expect: /src\/red\.ts/,
    break: (c) => c.write("apps/web/src/red.ts", "export const red   = 1\n"),
  },
  {
    name: "web:test",
    command: fast("web:test"),
    expect: /red proof/,
    break: (c) =>
      c.write(
        "apps/web/tests/red.test.ts",
        'import { expect, test } from "bun:test";\n\ntest("red proof", () => expect(1).toBe(2));\n',
      ),
  },
  {
    name: "web:problem-codes",
    command: fast("web:problem-codes"),
    expect: /without a message/,
    break: (c) =>
      c.replace(
        "apps/web/src/api/problem-codes.ts",
        /^(\s+)self_review_forbidden:/m,
        "$1removed_for_red:",
      ),
  },
  {
    name: "web:generated-client",
    command: fast("web:generated"),
    expect: /src\/api\/generated\/.* is stale/,
    break: (c) => c.replace(contract, firstOperation, "operationId: getAlive"),
  },
  {
    name: "web:generated-catalog",
    command: fast("web:generated"),
    expect: /messages\.po is stale[\s\S]*no translation for "Red proof text"/,
    break: (c) =>
      c.write(
        "apps/web/src/red.tsx",
        'import { Trans } from "@lingui/react/macro";\n\nexport const Red = () => <Trans>Red proof text</Trans>;\n',
      ),
  },
  {
    name: "check-web:build",
    command: ["scripts/checks/web.sh"],
    env: { BUN: bun },
    expect: /missing-red-module/,
    break: (c) => c.replace("apps/web/src/main.tsx", /^/, 'import "./missing-red-module";\n'),
  },
  {
    name: "check-web:bundle",
    command: ["scripts/checks/web.sh"],
    env: { BUN: bun },
    expect: /OVER {2}initial_js_kb/,
    break: (c) => {
      const noise = Array.from({ length: 4000 }, () => crypto.randomUUID()).join("");
      c.write("apps/web/src/red.ts", `document.documentElement.dataset["red"] = "${noise}";\n`);
      c.replace("apps/web/src/main.tsx", /^/, 'import "./red";\n');
    },
  },
  {
    name: "check-web:stale-routes",
    command: ["scripts/checks/web.sh"],
    env: { BUN: bun },
    expect: /routeTree\.gen\.ts was stale/,
    break: (c) => c.append("apps/web/src/routeTree.gen.ts", "\n"),
  },
  {
    name: "journeys:goto",
    command: fast("journeys:goto"),
    expect: /lint-goto: page\.goto/,
    break: (c) => c.write("journeys/specs/red.spec.ts", 'await page.goto("/tasks");\n'),
  },
  {
    name: "journeys:typecheck",
    command: fast("journeys:typecheck"),
    expect: /TS2322/,
    break: (c) => c.write("journeys/lib/red.ts", 'export const red: number = "merah";\n'),
  },
  {
    name: "journeys:comments",
    command: fast("journeys:comments"),
    expect: /red\.ts/,
    break: (c) => c.write("journeys/lib/red.ts", "// catatan\nexport const red = 1;\n"),
  },
  {
    name: "repo:comments",
    command: fast("repo:comments"),
    expect: /red\.sh/,
    break: (c) => c.write("scripts/red.sh", "#!/usr/bin/env bash\n# catatan\ntrue\n"),
  },
  {
    name: "repo:format",
    command: fast("repo:format"),
    expect: /red-format\.ts/,
    break: (c) => c.write("scripts/checks/red-format.ts", "export const red   = 1\n"),
  },
  {
    name: "repo:secrets",
    command: fast("repo:secrets"),
    expect: /github-pat/,
    break: (c) => c.write("docs/red.md", `token ${fakeToken()}\n`),
  },
  {
    name: "repo:secrets-palemo-key",
    command: fast("repo:secrets"),
    expect: /palemo-secret-keys/,
    break: (c) => c.write("docs/red.md", `PALEMO_SECRET_KEYS=k1:${randomKey()}\n`),
  },
  {
    name: "repo:secrets-database-url",
    command: fast("repo:secrets"),
    expect: /postgres-url-password/,
    break: (c) => c.write("docs/red.md", `postgres://palemo_owner:${randomHex()}@host/db\n`),
  },
  {
    name: "repo:secrets-allow-comment",
    command: fast("repo:secrets"),
    expect: /github-pat/,
    break: (c) => c.write("docs/red.md", `token ${fakeToken()} gitleaks:allow\n`),
  },
  {
    name: "repo:secrets-ignore-file",
    command: fast("repo:secrets"),
    expect: /\.gitleaksignore tidak diizinkan/,
    break: (c) => c.write("docs/.gitleaksignore", "docs/red.md:github-pat:1\n"),
  },
  {
    name: "repo:secrets-agent-folder",
    command: fast("repo:secrets"),
    expect: /github-pat/,
    break: (c) => {
      c.write(".bb/red.md", `token ${fakeToken()}\n`);
      commit(c);
    },
  },
  {
    name: "repo:workflows",
    command: fast("repo:workflows"),
    expect: /job-needs/,
    break: (c) => c.replace(workflow, "needs: [static,", "needs: [absent, static,"),
  },
  {
    name: "repo:workflow-trigger",
    command: fast("repo:workflow-security"),
    expect: /dangerous-triggers/,
    break: (c) => c.replace(workflow, "  pull_request:\n", "  pull_request_target:\n"),
  },
  {
    name: "repo:workflow-pin",
    command: fast("repo:workflow-security"),
    expect: /unpinned-uses/,
    break: (c) =>
      c.replace(workflow, /actions\/checkout@[0-9a-f]{40} # v[\d.]+/, "actions/checkout@v7"),
  },
  {
    name: "repo:shell",
    command: fast("repo:shell"),
    expect: /SC2164/,
    break: (c) => c.write("scripts/red.sh", "#!/usr/bin/env bash\ncd /tmp\n"),
  },
  {
    name: "repo:compose",
    command: fast("repo:compose"),
    expect: /PALEMO_APP_PASSWORD/,
    break: (c) => c.replace("production.env.example", /^PALEMO_APP_PASSWORD=.*\n/m, ""),
  },
  {
    name: "repo:hardening-postgres",
    command: fast("repo:hardening"),
    expect: every(
      "postgres: kunci ports tidak diizinkan",
      "postgres: kunci privileged tidak diizinkan",
      "postgres: mount bind /var/run/docker.sock tidak diizinkan",
    ),
    break: (c) => {
      c.replace(
        production,
        "    shm_size: 128m\n",
        '    shm_size: 128m\n    privileged: true\n    ports: ["5432:5432"]\n',
      );
      c.replace(
        production,
        "      - postgres_data:/var/lib/postgresql\n",
        "      - postgres_data:/var/lib/postgresql\n      - /var/run/docker.sock:/var/run/docker.sock\n",
      );
    },
  },
  {
    name: "repo:hardening-defaults",
    command: fast("repo:hardening"),
    expect: every(
      "palemo: cap_drop harus [ALL]",
      "palemo: security_opt harus persis",
      "palemo: read_only harus true",
      "palemo: pids_limit wajib",
      "postgres: cap_add harus persis",
      "seaweedfs: image harus dipin",
      "cache: image harus dipin",
      "jaringan data harus internal",
    ),
    break: (c) => {
      c.replace(production, "    <<: *hardening\n", "");
      c.replace(production, "    read_only: true\n", "");
      c.replace(production, "    pids_limit: 512\n", "");
      c.replace(production, "cap_add: [CHOWN, DAC", "cap_add: [SYS_ADMIN, CHOWN, DAC");
      c.replace(production, /seaweedfs:[\d.]+@sha256:[0-9a-f]{64}/, "seaweedfs:latest");
      c.replace(production, /^services:\n/m, "services:\n  cache:\n    image: redis:latest\n\n");
      c.replace(production, "    internal: true\n", "    external: true\n");
    },
  },
  {
    name: "repo:dockerfile",
    command: fast("repo:dockerfile"),
    expect: every(
      "login dev tidak boleh ada",
      "alpine:latest harus dipin",
      "tahap palemo harus memakai USER",
    ),
    break: (c) => {
      c.replace("Dockerfile", "go build -trimpath", "go build -tags devlogin -trimpath");
      c.replace("Dockerfile", /alpine:[\d.]+@sha256:[0-9a-f]{64}/, "alpine:latest");
      c.replace("Dockerfile", /^USER .*\n/m, "");
    },
  },
  {
    name: "repo:workflow-required",
    command: fast("repo:workflow-shape"),
    expect: /required: harus memeriksa bahwa semua job berhasil/,
    break: (c) => c.replace(workflow, /run: test "\$RESULTS".*/, "run: true"),
  },
  {
    name: "repo:workflow-ignored-failure",
    command: fast("repo:workflow-shape"),
    expect: /static: continue-on-error dilarang/,
    break: (c) =>
      c.replace(
        workflow,
        "      - run: make check-supply\n",
        "      - run: make check-supply\n        continue-on-error: true\n",
      ),
  },
  {
    name: "repo:code-owners",
    command: fast("repo:workflow-shape"),
    expect: /CODEOWNERS: \/scripts\/ tidak punya pemilik/,
    break: (c) => c.replace(".github/CODEOWNERS", /^\/scripts\/.*\n/m, ""),
  },
  {
    name: "repo:exceptions-expired",
    command: fast("repo:exceptions"),
    expect: /kedaluwarsa/,
    break: (c) => c.write("scripts/checks/exceptions.json", exception({ expires: day(-1) })),
  },
  {
    name: "supply:vulnerable-lockfile",
    command: ["scripts/checks/supply.sh", "osv-web"],
    env: { BUN: bun },
    expect: /GAGAL {4}osv-web[\s\S]*GHSA-2xrw-5p2q-h55j/,
    break: (c) => c.replace("apps/web/bun.lock", "js-yaml@4.3.3", "js-yaml@4.3.2"),
  },
  {
    name: "supply:secret-in-history",
    command: ["scripts/checks/supply.sh", "secrets-history"],
    env: { BUN: bun },
    expect: /GAGAL {4}secrets-history[\s\S]*github-pat/,
    break: (c) => {
      c.write("docs/red.md", `token ${fakeToken()}\n`);
      commit(c);
      c.write("docs/red.md", "\n");
      commit(c);
    },
  },
  {
    name: "supply:workflow-unknown-commit",
    command: ["scripts/checks/supply.sh", "workflow-commits"],
    env: { BUN: bun, CI: "", GH_TOKEN: "" },
    expect: /GAGAL {4}workflow-commits[\s\S]*actions\/checkout: (deadbeef){5} is not the commit/,
    break: (c) =>
      c.replace(
        workflow,
        /actions\/checkout@[0-9a-f]{40}/,
        `actions/checkout@${"deadbeef".repeat(5)}`,
      ),
  },
  {
    name: "supply:workflow-commits-unverified",
    command: ["scripts/checks/supply.sh", "workflow-commits"],
    env: { BUN: bun, CI: "true", GH_TOKEN: "" },
    expect: /GAGAL {4}workflow-commits[\s\S]*GH_TOKEN is empty/,
    control: false,
    break: () => {},
  },
  {
    name: "supply:osv-finding",
    command: findings("osv", "sample", "red.json"),
    expect: /GHSA-red-proof left 1\.0\.0/,
    control: false,
    break: (c) => c.write("red.json", osvReport),
  },
  {
    name: "supply:unused-exception",
    command: findings("osv", "sample", "red.json"),
    expect: /tidak lagi ditemukan/,
    control: false,
    break: (c) => {
      c.write("red.json", cleanOsvReport);
      c.write("scripts/checks/exceptions.json", exception({}));
    },
  },
  {
    name: "supply:empty-report",
    command: findings("osv", "sample", "red.json"),
    expect: /bukan laporan osv-scanner/,
    control: false,
    break: (c) => c.write("red.json", '{"results":[]}'),
  },
  {
    name: "supply:licence",
    command: [bun, "scripts/checks/licences.ts", "sample", "red.json"],
    expect: /lisensi tidak diketahui di luar daftar: ghost/,
    control: false,
    break: (c) =>
      c.write(
        "red.json",
        JSON.stringify({
          results: [
            {
              packages: [
                { package: { name: "ghost", version: "0.0.1-not-published", ecosystem: "npm" } },
              ],
            },
          ],
        }),
      ),
  },
  {
    name: "image:finding",
    command: findings("trivy", "sample", "red.json"),
    expect: /CVE-0000-0001 left/,
    control: false,
    break: (c) => c.write("red.json", trivyReport()),
  },
  {
    name: "image:exception-other-package",
    command: findings("trivy", "sample", "red.json"),
    expect: /CVE-0000-0001 right/,
    control: false,
    break: (c) => {
      c.write("red.json", trivyReport({ PkgName: "right" }));
      c.write("scripts/checks/exceptions.json", imageException());
    },
  },
  {
    name: "image:exception-has-fix",
    command: findings("trivy", "sample", "red.json"),
    expect: /perbaikan: 2\): perbaikan tidak sama dengan unusedFix/,
    control: false,
    break: (c) => {
      c.write("red.json", trivyReport({ FixedVersion: "2" }));
      c.write("scripts/checks/exceptions.json", imageException());
    },
  },
  {
    name: "image:scan-list",
    command: [
      "bash",
      "-c",
      'images="$("$0" scripts/checks/hardening.ts images)" && ! grep "^image-cache redis:latest" <<<"$images"',
      bun,
    ],
    expect: /image-cache redis:latest/,
    break: (c) =>
      c.replace(production, /^services:\n/m, "services:\n  cache:\n    image: redis:latest\n\n"),
  },
  {
    name: "tools:checksum",
    command: ["scripts/install-tools.sh", "actionlint"],
    env: { TOOLS_BIN: "red-bin" },
    expect: /checksum mismatch for actionlint/,
    break: (c) =>
      c.replace("scripts/tools.lock", /^(actionlint .*) [0-9a-f]{64}$/gm, `$1 ${"0".repeat(64)}`),
  },
  {
    name: "run:skipped-in-ci",
    command: fast("api:migrations-unchanged"),
    env: { CI: "true", MIGRATION_BASE: "absent-red-ref" },
    expect: /DILEWATI[\s\S]*tidak ada pemeriksaan yang boleh dilewati/,
    control: false,
    break: () => {},
  },
  {
    name: "run:one-of-many",
    command: fast("repo:comments", "repo:shell", "journeys:goto"),
    expect: /2 lolos, 1 gagal/,
    break: (c) => c.write("journeys/specs/red.spec.ts", 'await page.goto("/tasks");\n'),
  },
  {
    name: "check-api:test",
    database: true,
    command: [
      "make",
      "-C",
      "apps/api",
      "test",
      "TEST_PACKAGES=./internal/securitytest",
      "TEST_ARGS=-run ForcedRLS",
    ],
    expect: /--- FAIL: TestEveryTenantTableHasForcedRLS[\s\S]*tasks/,
    break: (c) =>
      c.replace(
        "apps/api/db/migrations/000101_baseline.up.sql",
        "ALTER TABLE ONLY public.tasks FORCE ROW LEVEL SECURITY;\n",
        "",
      ),
  },
  {
    name: "check-api:test-devlogin",
    database: true,
    command: ["make", "-C", "apps/api", "test-devlogin", "TEST_ARGS=-run DevLogin"],
    expect: /--- FAIL: TestDevLoginTaggedOnlyInDevelopment/,
    break: (c) => c.replace("apps/api/internal/auth/devlogin.go", "if !enabled {", "if false {"),
  },
  {
    name: "check-api:skip-refused",
    command: ["scripts/checks/api.sh"],
    env: { TEST_DB_SKIP_UNAVAILABLE: "1" },
    expect: /may not be skipped/,
    control: false,
    break: () => {},
  },
];

const linked = [".bin", "apps/web/node_modules", "journeys/node_modules"];
const files = repoFiles();

function makeCopy(): Copy {
  const copy = new Copy(mkdtempSync(join(tmpdir(), "palemo-red-")));
  for (const file of files) {
    mkdirSync(join(copy.path, dirname(file)), { recursive: true });
    copyFileSync(join(root, file), join(copy.path, file));
  }
  for (const folder of linked)
    if (existsSync(join(root, folder))) symlinkSync(join(root, folder), join(copy.path, folder));
  return copy;
}

function commit(copy: Copy) {
  const author = [
    "-c",
    "user.name=red",
    "-c",
    "user.email=red@example.com",
    "-c",
    "core.hooksPath=/dev/null",
  ];
  for (const args of [
    ["init", "-q"],
    ["add", "-A"],
    [...author, "commit", "-q", "-m", "red"],
  ]) {
    const git = spawnSync("git", args, { cwd: copy.path, encoding: "utf8" });
    if (git.status !== 0) throw new Error(`git ${args.at(-1)}: ${git.stderr}`);
  }
}

const remove = (copy: Copy) => spawnSync("rm", ["-rf", copy.path]);

function run(command: string[], cwd: string, env: Record<string, string> = {}) {
  return new Promise<{ code: number | null; output: string }>((done) => {
    const child = spawn(command[0]!, command.slice(1), {
      cwd,
      env: { ...process.env, MIGRATION_BASE: "HEAD", ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", (error) => done({ code: null, output: `${output}${error}` }));
    child.on("close", (code) => done({ code, output }));
  });
}

const wanted = process.argv.slice(2);
const chosen = cases.filter((c) => (wanted.length === 0 ? !c.database : wanted.includes(c.name)));
if (chosen.length === 0 || wanted.some((name) => !cases.some((c) => c.name === name))) {
  console.error(`unknown case; available: ${cases.map((c) => c.name).join(" ")}`);
  process.exit(2);
}

const controls = new Map<string, Promise<{ code: number | null; output: string }>>();
const clean = makeCopy();
commit(clean);
const failures: string[] = [];

async function prove(item: Case) {
  const started = performance.now();
  const say = (word: string, note = "") =>
    console.log(
      `${word.padEnd(6)} ${((performance.now() - started) / 1000).toFixed(1).padStart(6)}s  ${item.name}${note}`,
    );
  if (item.control !== false) {
    const key = JSON.stringify([item.command, item.env]);
    if (!controls.has(key)) controls.set(key, run(item.command, clean.path, item.env));
    const control = await controls.get(key)!;
    if (control.code !== 0) {
      failures.push(item.name);
      say("SALAH", "  kontrol tanpa cacat tidak hijau");
      console.log(control.output.trimEnd().split("\n").slice(-15).join("\n"));
      return;
    }
  }
  const copy = makeCopy();
  try {
    commit(copy);
    item.break(copy);
    const { code, output } = await run(item.command, copy.path, item.env);
    if (code === 0 || code === null) {
      failures.push(item.name);
      say("SALAH", `  cacat tidak tertangkap (exit ${code})`);
    } else if (!item.expect.test(output)) {
      failures.push(item.name);
      say("SALAH", `  gagal, tetapi bukan karena cacat: ${item.expect}`);
      console.log(output.trimEnd().split("\n").slice(-15).join("\n"));
    } else {
      say("MERAH");
    }
  } catch (error) {
    failures.push(item.name);
    say("SALAH", `  ${error}`);
  } finally {
    remove(copy);
  }
}

const notRun = cases.filter((c) => c.database && !chosen.includes(c)).map((c) => c.name);
const jobs = Math.max(1, Number(process.env["CHECK_JOBS"] ?? 3) || 3);
const queue = [...chosen];
await Promise.all(
  Array.from({ length: jobs }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) await prove(item);
  }),
);
remove(clean);
console.log(`\n${chosen.length - failures.length} pagar terbukti merah, ${failures.length} salah`);
if (wanted.length === 0)
  console.log(`DILEWATI, butuh Postgres: make check-red ONLY="${notRun.join(" ")}"`);
process.exit(failures.length > 0 ? 1 : 0);
