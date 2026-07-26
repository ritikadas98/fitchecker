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
  build: { outDir: "dist", emptyOutDir: true },
});
