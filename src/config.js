// config.js — defaults, merged with an optional .docs-drift.json, merged with CLI flags.
//
// Precedence, from lowest to highest priority:
//   built-in defaults  <  .docs-drift.json  <  command-line flags
// That's the convention most CLI tools follow (eslint, prettier, git): the file
// holds the project's settings, and a flag overrides them for one run.

import { readFile } from 'node:fs/promises';

export const DEFAULTS = {
  include: ['.'],
  exclude: ['node_modules', '.git', 'build', '.docusaurus'],
  packageScopes: ['*'], // "*" = every @scope/name; or list your own, e.g. ["@acme"]
  installCommands: true, // also check unscoped names in `npm install x`, `yarn add x`, etc.
  ignorePackages: [],
  renames: {}, // { "@old-scope/prefix-": "@new-scope/prefix-" }
  checks: ['packages', 'links', 'runtimes'], // "compact" is opt-in: it needs the compiler installed
  compactCommand: 'compact compile',
  samples: [], // the "samples" check: [{ lang, command, ext, requires }]: see README
  ignoreMarkers: ['docs-drift-ignore', 'nocompile'], // fence words that skip a sample
  failOn: 'error', // exit with code 1 if any finding is at least this severe
};

export async function loadConfig(configPath, overrides = {}) {
  let fileConfig = {};
  try {
    const text = await readFile(configPath, 'utf8');
    // An empty file (or /dev/null) means "no settings", not "broken JSON".
    fileConfig = text.trim() ? JSON.parse(text) : {};
  } catch (err) {
    if (err.code !== 'ENOENT') throw new Error(`could not read ${configPath}: ${err.message}`);
  }
  // Drop undefined overrides so a flag that wasn't passed doesn't erase a file setting.
  const flags = Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined));
  return { ...DEFAULTS, ...fileConfig, ...flags };
}
