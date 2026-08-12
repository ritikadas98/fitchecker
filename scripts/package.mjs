/**
 * Package dist/ into the release zip.
 *
 * Run via `npm run package`, which chains eval -> build -> this script, so
 * a zip can only be produced from a green test run and a fresh build.
 *
 * The zip is named from package.json's version and the archive's contents
 * sit at the root (manifest.json at top level), matching what the README's
 * install steps describe: unzip, then "Load unpacked" the unzipped folder.
 *
 * Guards against the 0.6.0 failure mode: it refuses to package if the
 * built manifest's version doesn't match package.json, which would mean
 * the injection in vite.config.ts silently stopped working.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const distDir = path.join(root, "dist");
const builtManifestPath = path.join(distDir, "manifest.json");

if (!existsSync(builtManifestPath)) {
  console.error("✗ dist/manifest.json not found — run `npm run build` first.");
  process.exit(1);
}

const builtManifest = JSON.parse(readFileSync(builtManifestPath, "utf8"));
if (builtManifest.version !== pkg.version) {
  console.error(
    `✗ version mismatch: package.json is ${pkg.version} but dist/manifest.json is ${builtManifest.version}.\n` +
      `  vite.config.ts is supposed to inject the version — check that it still does.`,
  );
  process.exit(1);
}

const zipName = `fitcheck-${pkg.version}.zip`;
const zipPath = path.join(root, zipName);
rmSync(zipPath, { force: true });

// Zip the CONTENTS of dist/, not the directory itself, so manifest.json
// lands at the archive root.
//
// `zip` is not installed on Windows, which is where this actually gets run, so
// the script used to die with spawnSync ENOENT and no release could be built.
// Try `zip` first (macOS/Linux, and -x '.*' drops .DS_Store and friends), then
// fall back to PowerShell's Compress-Archive. No new dependency either way.
function makeZip() {
  try {
    execFileSync("zip", ["-rq", zipPath, ".", "-x", ".*"], {
      cwd: distDir,
      stdio: "inherit",
    });
    return "zip";
  } catch (err) {
    if (err?.code !== "ENOENT") throw err;
  }

  execFileSync(
    "powershell",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      // Trailing \* takes the contents rather than the folder itself.
      `Compress-Archive -Path '${distDir}\\*' -DestinationPath '${zipPath}' -Force`,
    ],
    { stdio: "inherit" },
  );
  return "Compress-Archive";
}

const zipper = makeZip();

const sizeMb = (statSync(zipPath).size / 1024 / 1024).toFixed(1);
console.log(`✓ ${zipName} (${sizeMb} MB) via ${zipper} — manifest version ${builtManifest.version}`);
console.log(`  Next: git tag ${pkg.version} && gh release create ${pkg.version} ${zipName}`);
