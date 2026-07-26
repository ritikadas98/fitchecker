/**
 * Build-time globals injected by Vite's `define`.
 *
 * `__FITCHECK_VERSION__` is substituted with the `version` field from
 * package.json at build time, which is the single source of truth for the
 * extension's version. See vite.config.ts.
 *
 * Nothing should hardcode a version string alongside it — that is how
 * 0.6.0 shipped a build whose manifest, tag, and README disagreed.
 */
declare const __FITCHECK_VERSION__: string;
