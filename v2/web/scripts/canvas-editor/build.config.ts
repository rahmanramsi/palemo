import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const sourceDir = requiredEnv("CANVAS_EDITOR_SOURCE");
const outDir = requiredEnv("CANVAS_EDITOR_OUT");
const commit = requiredEnv("CANVAS_EDITOR_COMMIT");
const { version } = JSON.parse(readFileSync(`${sourceDir}/package.json`, "utf8")) as {
  version: string;
};

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const workersAsFilesForStrictCsp: Plugin = {
  name: "workers-as-files",
  enforce: "pre",
  resolveId(source, importer) {
    if (!source.endsWith("?worker&inline")) return null;
    return this.resolve(source.replace("&inline", ""), importer, { skipSelf: true });
  },
};

const manifestOfInstalledEditor: Plugin = {
  name: "installed-editor-manifest",
  enforce: "post",
  generateBundle(_options, bundle) {
    const files = Object.values(bundle);
    const entry = files.find((file) => file.type === "chunk" && file.isEntry)?.fileName;
    const style = files.find((file) => file.fileName.endsWith(".css"))?.fileName;
    if (!entry || !style) this.error("The editor build has no entry script or no stylesheet.");
    this.emitFile({
      type: "asset",
      fileName: "manifest.json",
      source: `${JSON.stringify({ version, commit, entry, style }, null, 2)}\n`,
    });
  },
};

export default defineConfig({
  root: sourceDir,
  base: "./",
  configFile: false,
  publicDir: false,
  logLevel: "warn",
  plugins: [workersAsFilesForStrictCsp, manifestOfInstalledEditor],
  resolve: {
    alias: {
      katex: fileURLToPath(new URL("./latex-not-supported.js", import.meta.url)),
      "@": `${sourceDir}/src`,
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    sourcemap: false,
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: `${sourceDir}/src/editor/index.ts`,
      preserveEntrySignatures: "strict",
      output: {
        hashCharacters: "hex",
        entryFileNames: "canvas-editor-[hash:16].js",
        assetFileNames: "assets/[name]-[hash:16][extname]",
        chunkFileNames: "assets/[name]-[hash:16].js",
      },
    },
  },
});
