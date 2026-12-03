// packages.js — find npm package references in docs and ask the npm registry
// whether they are still accurate.
//
// Docs mention packages in three common shapes:
//   1. prose or imports:  import { x } from '@midnight-ntwrk/ledger'
//   2. install commands:  npm install @midnight-ntwrk/wallet@4.0.0
//   3. package.json:      "@midnight-ntwrk/compact-runtime": "^0.9.0"
//
// For each package we fetch its metadata once and report:
//   error    the package does not exist on npm (typo, renamed, or never published)
//   error    a pinned version does not exist
//   warning  the package's latest release is deprecated (often "moved to a new name")
//   warning  a pinned version is deprecated, or is a breaking release behind latest
//   info     a pinned version is behind latest, but not by a breaking release

import { parseVersion, compareVersions, isBreakingBehind } from '../semver.js';

const REGISTRY = 'https://registry.npmjs.org';

/** Build the regular expressions for the configured scopes, e.g. ["@midnight-ntwrk"]. */
function buildPatterns(scopes) {
  // Escape regex special characters in the scope name (the "-" and "." matter here).
  const scopeAlt = scopes.map((s) => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')).join('|');
  return {
    // (scope)/(name) optionally followed by @(version)
    inline: new RegExp(`(?<![\\w/])(${scopeAlt})/([a-z0-9][a-z0-9._-]*)(?:@(\\d[0-9A-Za-z.+-]*))?`, 'g'),
    // "scope/name": "range"   (package.json dependency lines)
    manifest: new RegExp(`"(${scopeAlt})/([a-z0-9][a-z0-9._-]*)"\\s*:\\s*"([^"]+)"`, 'g'),
  };
}

/** Clean trailing punctuation that prose often glues onto a name: "see @x/y." */
const trimTail = (s) => s?.replace(/[.\-_]+$/, '');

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
        // From a range like "^0.9.0" or "~1.2.3-rc.1", keep the version itself.
        const version = m[3].match(/\d+\.\d+\.\d+[0-9A-Za-z.+-]*/)?.[0] ?? null;
        refs.push({ name, version, file: doc.file, line: i + 1 });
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

/** Turn refs + registry info into findings. Pure function: easy to unit-test. */
export function evaluateRefs(refs, infoByName, renames = {}) {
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
  const refs = extractPackageRefs(docs, config.packageScopes).filter((r) => !ignore.some((re) => re.test(r.name)));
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

  return { findings: evaluateRefs(refs, infoByName, config.renames), notes: problems, stats: { references: refs.length, packages: names.length } };
}
