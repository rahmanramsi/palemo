import { lingui } from "@lingui/vite-plugin";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

const apiTarget = process.env["PALEMO_API_URL"] ?? "http://127.0.0.1:8081";

const productionCsp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join("; ");

const lazyDepsMissedByEntryCrawl = [
  "@tanstack/react-form",
  "@base-ui/react/alert-dialog",
  "@base-ui/react/drawer",
  "@base-ui/react/merge-props",
  "@base-ui/react/select",
  "@base-ui/react/use-render",
];

const preloadOnlyEntryImportsToKeepEntrySmall = (
  _file: string,
  deps: string[],
  { hostType }: { hostType: "html" | "js" },
) => (hostType === "html" ? deps : []);

const linguiMacrosExpandedBeforeReactCompiler = [
  lingui({ macroTransform: true }),
  babel({ presets: [reactCompilerPreset()] }),
];

export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    ...linguiMacrosExpandedBeforeReactCompiler,
    tailwindcss(),
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  optimizeDeps: {
    entries: ["index.html", "src/**/*.{ts,tsx}"],
    include: lazyDepsMissedByEntryCrawl,
  },
  server: {
    proxy: {
      "/canvas-editor": { target: apiTarget, changeOrigin: false },
      "/api": { target: apiTarget, changeOrigin: false },
    },
  },
  preview: {
    headers: { "Content-Security-Policy": productionCsp },
    proxy: {
      "/canvas-editor": { target: apiTarget, changeOrigin: false },
      "/api": { target: apiTarget, changeOrigin: false },
    },
  },
  build: {
    assetsInlineLimit: 0,
    rolldownOptions: { checks: { bundlerTimings: false } },
    modulePreload: {
      polyfill: false,
      resolveDependencies: preloadOnlyEntryImportsToKeepEntrySmall,
    },
  },
});
