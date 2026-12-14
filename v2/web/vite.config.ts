import { lingui } from "@lingui/vite-plugin";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

// Go API dev address: v2/api/.env.example HTTP_ADDR=127.0.0.1:8081.
const apiTarget = process.env["PALEMO_API_URL"] ?? "http://127.0.0.1:8081";

// Intended production CSP (sent by the Go API for index.html; see README.md). `vite preview` sends
// the same header so the production build can be checked for violations locally.
const productionCsp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export default defineConfig({
  plugins: [
    // Must run before the React plugin so generated route files are code-split.
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    // Lingui macros expand in the plugin's own (non-Babel) transform. It and babel() are both
    // `enforce: "pre"`, so array order decides: macros expand before React Compiler sees the code.
    lingui({ macroTransform: true }),
    // Babel only for React Compiler (W1).
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  optimizeDeps: {
    // Crawl every source file at dev start, so lazily imported UI (menus, sheets, dialogs) doesn't
    // trigger a mid-session dependency re-optimization and full reload ("Invalid hook call").
    entries: ["index.html", "src/**/*.{ts,tsx}"],
    // The entry crawl misses these (seen in W2 e2e: each was optimized on first use, then a full
    // reload with "Invalid hook call"), so pre-bundle them explicitly. Dev only.
    include: [
      "@tanstack/react-form",
      "@base-ui/react/alert-dialog",
      "@base-ui/react/drawer",
      "@base-ui/react/merge-props",
      "@base-ui/react/select",
      "@base-ui/react/use-render",
    ],
  },
  server: {
    proxy: {
      // changeOrigin false: the API must see the browser's Origin/Sec-Fetch-Site (no CSRF token, §3).
      "/api": { target: apiTarget, changeOrigin: false },
      // Wordcraft (knowledge editor): served by the API under /editor/, framed same-origin.
      "/editor": { target: apiTarget, changeOrigin: false },
    },
  },
  preview: {
    headers: { "Content-Security-Policy": productionCsp },
    proxy: {
      "/api": { target: apiTarget, changeOrigin: false },
      // Wordcraft (knowledge editor): served by the API under /editor/, framed same-origin.
      "/editor": { target: apiTarget, changeOrigin: false },
    },
  },
  build: {
    // Never inline assets as data: URIs, so the CSP needs no data: source.
    assetsInlineLimit: 0,
    // The timings warning only reports that React Compiler's Babel transform dominates build time
    // (expected, W1); it is not actionable and would hide real warnings in the build log.
    rolldownOptions: { checks: { bundlerTimings: false } },
    // Keep the entry small (bundle budget: initial JS must not grow). Vite's per-dynamic-import
    // preload list names every shared chunk of every lazy route (~1.8 kB gzip in the entry at W3),
    // so lazy JS deps are not listed; index.html still preloads the entry's own imports. A route's
    // shared chunks then load after its chunk, which `defaultPreload: "intent"` hides on hover/focus.
    modulePreload: {
      // The polyfill (~0.3 kB gzip in the entry) only helps browsers without <link rel=modulepreload>
      // (Safari < 17); there the entry's static imports still load, one module-graph step later.
      polyfill: false,
      resolveDependencies: (_file, deps, { hostType }) => (hostType === "html" ? deps : []),
    },
  },
});
