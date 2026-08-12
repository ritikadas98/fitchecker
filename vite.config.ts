/**
 * Vite config for the Chrome extension build.
 *
 * package.json's `version` is the SINGLE SOURCE OF TRUTH for the
 * extension version. It is injected in two places at build time:
 *   - into the generated manifest (manifest.json deliberately omits a
 *     `version` field, so there is nothing to drift out of sync)
 *   - into `__FITCHECK_VERSION__`, the content script's fingerprint log
 *
 * This exists because 0.6.0 shipped with the git tag, the manifest, and
 * the README all claiming different versions. Bump package.json once and
 * every consumer follows.
 */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { crx, type ManifestV3Export } from "@crxjs/vite-plugin";
import manifest from "./manifest.json" with { type: "json" };
import pkg from "./package.json" with { type: "json" };

const versionedManifest = { ...manifest, version: pkg.version } as ManifestV3Export;

export default defineConfig({
  plugins: [react(), crx({ manifest: versionedManifest })],
  define: {
    __FITCHECK_VERSION__: JSON.stringify(pkg.version),
  },
  server: { port: 5173, strictPort: true, hmr: { port: 5173 } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // Vite emits <link rel="modulepreload"> hints for shared chunks. Chrome
    // loads extension resources through a different path and declines them,
    // logging "cross-world extension resource mismatch" plus a "preloaded but
    // not used" warning for every chunk, every time the panel opens. Nothing
    // breaks — the module tag fetches them a moment later — but the console
    // fills with noise that looks like a fault. The panel is a handful of small
    // local files, so the hints buy nothing here anyway.
    modulePreload: false,
  },
});
