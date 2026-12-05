// packages.js — find npm package references in docs and ask the npm registry
// whether they are still accurate.
//
// Docs mention packages in three common shapes:
//   1. prose or imports:  import { x } from '@midnight-ntwrk/ledger'
//   2. install commands:  npm install @midnight-ntwrk/wallet@4.0.0
//   3. package.json:      "@midnight-ntwrk/compact-runtime": "^0.9.0"
//
// Scoped names (@scope/name) are found anywhere: nothing else looks like them.
// Unscoped names (react) are only trusted inside install commands: see extractInstallRefs.
//
// For each package we fetch its metadata once and report:
//   error    the package does not exist on npm (typo, renamed, or never published)
//   error    a pinned version does not exist
//   warning  the package's latest release is deprecated (often "moved to a new name")
//   warning  a pinned version is deprecated, or is a breaking release behind latest
//   info     a pinned version is behind latest, but not by a breaking release

import { parseVersion, compareVersions, isBreakingBehind } from '../semver.js';

const REGISTRY = 'https://registry.npmjs.org';

// What any npm scope looks like: "@" then a lowercase name. Used for the "*" setting.
const ANY_SCOPE = '@[a-z0-9][a-z0-9._-]*';

/**
 * Build the regular expressions for the configured scopes, e.g. ["@midnight-ntwrk"].
 * "*" means "every scope": any @scope/name in the docs is checked.
 */
function buildPatterns(scopes) {
  // Escape regex special characters in the scope name (the "-" and "." matter here).
  const scopeAlt = scopes.includes('*')
    ? ANY_SCOPE
    : scopes.map((s) => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')).join('|');
  return {
    // (scope)/(name) optionally followed by @(version)
    inline: new RegExp(`(?<![\\w/])(${scopeAlt})/([a-z0-9][a-z0-9._-]*)(?:@(\\d[0-9A-Za-z.+-]*))?`, 'g'),
    // "scope/name": "range"   (package.json dependency lines)
    manifest: new RegExp(`"(${scopeAlt})/([a-z0-9][a-z0-9._-]*)"\\s*:\\s*"([^"]+)"`, 'g'),
  };
}

/** Clean trailing punctuation that prose often glues onto a name: "see @x/y." */
const trimTail = (s) => s?.replace(/[.\-_]+$/, '');

/** From a range like "^0.9.0" or "~1.2.3-rc.1", keep the version itself; "latest" -> null. */
const versionFrom = (range) => range?.match(/\d+\.\d+\.\d+[0-9A-Za-z.+-]*/)?.[0] ?? null;

// Unscoped names ("react", "express") look like ordinary words, so we can't search
// prose for them: "react to the change" would become a package. We only trust them
// where nothing *but* a package can appear: right after an install command.
//   npm install / npm i / npm add, pnpm add / install, yarn add, yarn global add, bun add
// npx is left out on purpose: it takes a *command* name, which isn't always the
// package name. `npx tsc` runs TypeScript, but "tsc" on npm is an unrelated package.
const INSTALL = /(?:^|[\s;&|(`$])(?:npm|pnpm|bun)\s+(?:install|i|add)\s+([^\n;&|`#>]*)|(?:^|[\s;&|(`$])yarn\s+(?:global\s+)?add\s+([^\n;&|`#>]*)/g;
// A valid unscoped npm name, optionally with @version: lowercase, no slash.
const UNSCOPED = /^([a-z0-9][a-z0-9._-]*)(?:@(.+))?$/;
// Same CommonMark inline-code rule as links.js: N backticks open, exactly N close.
const INLINE_CODE = /(?<!`)(`+)(?!`)([\s\S]*?)(?<!`)\1(?!`)/g;

/**
 * Find unscoped packages named in install commands, in code blocks or inline code.
 * Scoped names are skipped here: the scope patterns above already handle them.
 */
export function extractInstallRefs(doc) {
  const refs = [];
  doc.lines.forEach((text, i) => {
    // In a code block, the whole line is code. In prose, only `inline code` is.
    const snippets = doc.inCode[i] ? [text] : [...text.matchAll(INLINE_CODE)].map((m) => m[2]);
    for (const snippet of snippets) {
      for (const m of snippet.matchAll(INSTALL)) {
        const tokens = (m[1] ?? m[2]).trim().split(/\s+/).filter((t) => t && !t.startsWith('-') && t !== '\\');
        for (const token of tokens) {
          const u = token.match(UNSCOPED); // skips @scoped, ./paths, git URLs, <placeholders>, $VARS
          if (!u || token.includes('=')) continue;
          refs.push({ name: u[1], version: versionFrom(u[2]), file: doc.file, line: i + 1 });
        }
      }
    }
  });
  return refs;
}

/**
 * Pull every package reference out of the parsed docs.
 * Returns [{ name, version|null, file, line }].
 */
export function extractPackageRefs(docs, scopes) {
  const { inline, manifest } = buildPatterns(scopes);
  const refs = [];

  for (const doc of docs) {
    doc.lines.forEach((text, i) => {
      const seen = new Set(); // avoid double-counting a ref matched by both patterns

      for (const m of text.matchAll(manifest)) {
        const name = `${m[1]}/${m[2]}`;
        refs.push({ name, version: versionFrom(m[3]), file: doc.file, line: i + 1 });
        seen.add(name);
      }

      for (const m of text.matchAll(inline)) {
        const name = `${m[1]}/${trimTail(m[2])}`;
        if (seen.has(name)) continue;
        refs.push({ name, version: trimTail(m[3]) ?? null, file: doc.file, line: i + 1 });
      }
    });
  }
  return refs;
}

/**
 * Fetch "abbreviated" metadata for a package. The special Accept header asks npm
 * for the slim document `npm install` itself uses: version list, dist-tags, and
 * any per-version `deprecated` message, without READMEs. That makes it much smaller.
 *
 * Returns { exists: false } on 404, or { exists: true, latest, versions }.
 */
export async function fetchPackageInfo(name, fetchImpl = fetch) {
  // Scoped names must have the slash encoded: @scope%2fname
  const url = `${REGISTRY}/${name.replace('/', '%2f')}`;
  const res = await fetchImpl(url, { headers: { accept: 'application/vnd.npm.install-v1+json' } });
  if (res.status === 404) return { exists: false };
  if (!res.ok) throw new Error(`npm registry returned HTTP ${res.status} for ${name}`);
  const body = await res.json();
  return { exists: true, latest: body['dist-tags']?.latest ?? null, versions: body.versions ?? {} };
}

/**
 * Does this scope have any public packages at all? Asked only when a package in it
 * wasn't found. A scope with none isn't an npm scope: it's usually a path alias
 * (Docusaurus's "@site/src/...", a TypeScript "@src/...") or a private registry.
 */
export async function scopeHasPackages(scope, fetchImpl = fetch) {
  const url = `${REGISTRY}/-/v1/search?text=scope:${encodeURIComponent(scope.slice(1))}&size=1`;
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`npm search returned HTTP ${res.status} for ${scope}`);
  return (await res.json()).total > 0;
}

/** Run `worker` over `items` with at most `limit` running at once (be polite to npm). */
async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const i = next++;
      results[i] = await worker(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return results;
}

/**
 * Apply the config's `renames` map: { "old prefix": "new prefix" }.
 * Returns the new name, or null if no rule matches. The longest prefix wins, so a
 * specific rule beats a general one.
 *
 * Why a hand-maintained map instead of asking npm? Sometimes npm can't know. When a
 * project moves to a new scope but keeps publishing the old one too, both look
 * equally alive. Which one is canonical is a decision the maintainers make, so it
 * belongs in config where they can write it down.
 */
export function applyRename(name, renames = {}) {
  const match = Object.keys(renames)
    .filter((prefix) => name.startsWith(prefix))
    .sort((a, b) => b.length - a.length)[0];
  return match ? renames[match] + name.slice(match.length) : null;
}

/**
 * Turn refs + registry info into findings. Pure function: easy to unit-test.
 * `notOnNpm` holds scopes with no public packages (see scopeHasPackages).
 */
export function evaluateRefs(refs, infoByName, renames = {}, notOnNpm = new Set()) {
  const findings = [];
  const add = (ref, severity, rule, message) =>
    findings.push({ check: 'packages', rule, severity, file: ref.file, line: ref.line, package: ref.name, message });

  for (const ref of refs) {
    const renamed = applyRename(ref.name, renames);
    if (renamed && renamed !== ref.name) {
      add(ref, 'warning', 'package-renamed', `${ref.name} has moved: use ${renamed}`);
    }

    const info = infoByName.get(ref.name);
    if (!info) continue; // lookup failed: reported separately as a check error

    const scope = ref.name.startsWith('@') ? ref.name.split('/')[0] : null;
    if (!info.exists && notOnNpm.has(scope)) {
      add(ref, 'info', 'scope-not-on-npm', `${scope} has no packages on npm, so ${ref.name} looks like a path alias or a private package (add it to ignorePackages to hide this)`);
      continue;
    }
    if (!info.exists) {
      add(ref, 'error', 'package-not-found', `${ref.name} does not exist on npm (renamed, misspelled, or unpublished?)`);
      continue;
    }

    const latestMeta = info.versions[info.latest];
    if (latestMeta?.deprecated) {
      add(ref, 'warning', 'package-deprecated', `${ref.name} is deprecated: "${latestMeta.deprecated}"`);
    }

    if (!ref.version) continue;
    const pinned = info.versions[ref.version];
    if (!pinned) {
      add(ref, 'error', 'version-not-found', `${ref.name}@${ref.version} does not exist on npm (latest is ${info.latest})`);
      continue;
    }
    if (pinned.deprecated && !latestMeta?.deprecated) {
      add(ref, 'warning', 'version-deprecated', `${ref.name}@${ref.version} is deprecated: "${pinned.deprecated}"`);
    }
    if (parseVersion(ref.version) && parseVersion(info.latest) && compareVersions(ref.version, info.latest) < 0) {
      const breaking = isBreakingBehind(ref.version, info.latest);
      add(
        ref,
        breaking ? 'warning' : 'info',
        'version-behind',
        `${ref.name}@${ref.version} is behind latest ${info.latest}${breaking ? ' (breaking release)' : ''}`,
      );
    }
  }
  return findings;
}

/** The check's entry point: same signature as every other check. */
export async function checkPackages(docs, config, { fetchImpl = fetch } = {}) {
  // "@scope/example-*" style patterns: example apps use private workspace names
  // that were never meant to be published, so "not on npm" isn't a bug for them.
  const ignore = (config.ignorePackages ?? []).map(
    (p) => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'),
  );
  const found = extractPackageRefs(docs, config.packageScopes ?? ['*']);
  if (config.installCommands !== false) found.push(...docs.flatMap(extractInstallRefs));
  const refs = found.filter((r) => !ignore.some((re) => re.test(r.name)));
  const names = [...new Set(refs.map((r) => r.name))];

  const infoByName = new Map();
  const problems = [];
  await mapLimit(names, 8, async (name) => {
    try {
      infoByName.set(name, await fetchPackageInfo(name, fetchImpl));
    } catch (err) {
      problems.push(`could not look up ${name}: ${err.message}`);
    }
  });

  // A missing package in a scope you listed is a real error. In a scope matched only
  // by "*", first ask whether that scope exists on npm at all, so path aliases like
  // "@site/src" aren't reported as missing packages.
  const listed = new Set(config.packageScopes ?? ['*']);
  const unlistedScopes = [...new Set(
    names.filter((n) => n.startsWith('@') && infoByName.get(n)?.exists === false)
      .map((n) => n.split('/')[0])
      .filter((s) => !listed.has(s)),
  )];
  const notOnNpm = new Set();
  await mapLimit(unlistedScopes, 4, async (scope) => {
    try {
      if (!(await scopeHasPackages(scope, fetchImpl))) notOnNpm.add(scope);
    } catch (err) {
      problems.push(`could not look up scope ${scope}: ${err.message}`); // fall back to reporting errors
    }
  });

  return { findings: evaluateRefs(refs, infoByName, config.renames, notOnNpm), notes: problems, stats: { references: refs.length, packages: names.length } };
}
