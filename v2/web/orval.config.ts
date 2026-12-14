// Orval 8 client generation (PLAN W5): fetch + TanStack Query hooks + Zod schemas from the API
// contract. Run with `bun run api:generate`. The spec is owned by v2/api and is only read here.
// Output in src/api/generated/ is committed (D2) and excluded from Prettier and ESLint.
import { defineConfig } from "orval";

const input = { target: "../api/openapi.yaml" };

export default defineConfig({
  palemo: {
    input,
    output: {
      mode: "tags-split",
      target: "src/api/generated/endpoints",
      schemas: "src/api/generated/model",
      client: "react-query",
      httpClient: "fetch",
      // Paths in the spec are relative to `servers[0].url` (/api/v1, same origin).
      baseUrl: { getBaseUrlFromSpecification: true },
      clean: true,
      indexFiles: false,
      // Header parameters (Idempotency-Key, If-Match) become typed function arguments.
      headers: true,
      override: {
        mutator: { path: "src/api/client.ts", name: "apiFetch" },
        // Success = the resource itself (PLAN §3), not a {data, status, headers} wrapper.
        fetch: { includeHttpResponseReturnType: false },
        query: {
          version: 5,
          signal: true,
          shouldExportKeys: true,
        },
      },
    },
  },
  palemoZod: {
    input,
    output: {
      mode: "tags-split",
      target: "src/api/generated/zod",
      client: "zod",
      fileExtension: ".zod.ts",
      clean: true,
      indexFiles: false,
    },
  },
});
