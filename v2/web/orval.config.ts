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
      baseUrl: { getBaseUrlFromSpecification: true },
      clean: true,
      indexFiles: false,
      headers: true,
      override: {
        mutator: { path: "src/api/client.ts", name: "apiFetch" },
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
