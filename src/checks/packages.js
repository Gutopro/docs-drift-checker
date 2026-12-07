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
    // (scope)/(name) optionally followed by @(version). Only a full x.y.z counts as a
    // pin: "@11" or "@0.7.x" mean "any 11.*" / "any 0.7.*", which can't be "not found".
    inline: new RegExp(`(?<![\\w/])(${scopeAlt})/([a-z0-9][a-z0-9._-]*)(?:@(\\d+\\.\\d+\\.\\d+(?:[-+][0-9A-Za-z.+-]*)?)(?!\\w|\\.\\w))?`, 'g'),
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
          refs.push({ name: u[1], version: versionFrom(u[2]), file: doc.file, line: i + 1, text, inCode: true });
        }
      }
    }
  });
  return refs;
}

/**
 * Pull every package reference out of the parsed docs.
 * Returns [{ name, version|null, file, line, text, inCode }]. `inCode` is true when
 * the line is something readers copy: a code block, or an install command.
 */
export function extractPackageRefs(docs, scopes) {
  const { inline, manifest } = buildPatterns(scopes);
  const refs = [];
  const installLine = new RegExp(INSTALL.source); // no "g" flag: .test() keeps no state

  for (const doc of docs) {
    doc.lines.forEach((text, i) => {
      const seen = new Set(); // avoid double-counting a ref matched by both patterns
      const at = { file: doc.file, line: i + 1, text, inCode: doc.inCode[i] || installLine.test(text) };

      for (const m of text.matchAll(manifest)) {
        const name = `${m[1]}/${m[2]}`;
        refs.push({ name, version: versionFrom(m[3]), ...at });
        seen.add(name);
      }

      for (const m of text.matchAll(inline)) {
        const name = `${m[1]}/${trimTail(m[2])}`;
        if (seen.has(name)) continue;
        refs.push({ name, version: trimTail(m[3]) ?? null, ...at });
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
  let res = await fetchImpl(url);
  // npm's search is rate-limited (HTTP 429, "too many requests"). Wait and retry
  // a couple of times, longer each time, before giving up.
  for (let wait = 1000; res.status === 429 && wait <= 4000; wait *= 2) {
    await new Promise((done) => setTimeout(done, wait));
    res = await fetchImpl(url);
  }
  if (!res.ok) throw new Error(`npm search returned HTTP ${res.status} for ${scope}`);
  return (await res.json()).total > 0;
}

/** Is `name` published on JSR (jsr.io), the other JavaScript registry? Scoped names only. */
export async function existsOnJsr(name, fetchImpl = fetch) {
  const res = await fetchImpl(`https://jsr.io/${name}/meta.json`);
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`jsr.io returned HTTP ${res.status} for ${name}`);
  return true;
}

/**
 * A missing package can still be a correct reference. Ask the authorities that could
 * explain it, and return a finding to report instead of "not found", or null.
 *   - the scope has no npm packages at all  -> a path alias ("@site/src") or private
 *   - it's on JSR                           -> the docs may install it from there
 *   - "@scope/eslint-plugin" exists          -> it's an ESLint rule name, not a package
 */
export async function explainMissing(name, { scopeListed = false, cache = new Map() } = {}, fetchImpl = fetch) {
  const scope = name.split('/')[0];
  // Ask about each scope once per run, however many missing names share it. The
  // cache holds the *promise*, so names checked at the same moment share one request.
  const ask = (key, question) => cache.get(key) ?? cache.set(key, question()).get(key);
  if (!scopeListed && !(await ask(`scope:${scope}`, () => scopeHasPackages(scope, fetchImpl)))) {
    return { rule: 'scope-not-on-npm', message: `${scope} has no packages on npm, so ${name} looks like a path alias or a private package (add it to ignorePackages to hide this)` };
  }
  if (await existsOnJsr(name, fetchImpl)) {
    return { rule: 'package-on-jsr', message: `${name} isn't on npm, but it is published on JSR (jsr.io): make sure the docs install it from there` };
  }
  if ((await ask(`eslint:${scope}`, () => fetchPackageInfo(`${scope}/eslint-plugin`, fetchImpl))).exists) {
    return { rule: 'eslint-rule', message: `${name} isn't a package; ${scope}/eslint-plugin exists, so it's probably an ESLint rule name` };
  }
  return null;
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

// Words that show a line already knows the package is old: it's warning readers,
// or telling them to remove it.
const AWARE = /\b(deprecat\w*|legacy|migrat\w*|renamed|replac\w*|supersed\w*|no longer|uninstall|(?:npm|pnpm|yarn|bun) (?:rm|remove))\b/i;
// Pages whose whole topic is moving from an old version to a new one.
const MIGRATION_PAGE = /migrat|upgrad|changelog|release[-_ ]?notes/i;

/**
 * An old or deprecated package is a problem when the docs tell readers to install
 * or import it. It isn't when the docs are *talking about* it: explaining a
 * deprecation, guiding a migration, or naming it in a sentence. Returns why this
 * reference is probably intentional, or null if it's a real problem.
 * Exported so it can be unit-tested.
 */
export function whyIntentional(ref) {
  if (MIGRATION_PAGE.test(ref.file ?? '')) return 'on a migration or upgrade page';
  if (AWARE.test(ref.text ?? '')) return 'the line already discusses the change';
  if (ref.inCode === false) return 'named in text, not installed or imported';
  return null;
}

/**
 * Turn refs + registry info into findings. Pure function: easy to unit-test.
 * `explained` maps missing package names to a finding that explains them (see explainMissing).
 */
export function evaluateRefs(refs, infoByName, renames = {}, explained = new Map()) {
  const findings = [];
  const add = (ref, severity, rule, message) =>
    findings.push({ check: 'packages', rule, severity, file: ref.file, line: ref.line, package: ref.name, message });
  // For "it's old" warnings, check whether the docs mean it. If so, keep the finding
  // as info (visible with --verbose) instead of a warning, and say why.
  const addOld = (ref, rule, message) => {
    const why = whyIntentional(ref);
    add(ref, why ? 'info' : 'warning', rule, why ? `${message} (shown as info: ${why})` : message);
  };

  for (const ref of refs) {
    const renamed = applyRename(ref.name, renames);
    if (renamed && renamed !== ref.name) {
      add(ref, 'warning', 'package-renamed', `${ref.name} has moved: use ${renamed}`);
    }

    const info = infoByName.get(ref.name);
    if (!info) continue; // lookup failed: reported separately as a check error

    const why = !info.exists && explained.get(ref.name);
    if (why) {
      add(ref, 'info', why.rule, why.message);
      continue;
    }
    if (!info.exists) {
      add(ref, 'error', 'package-not-found', `${ref.name} does not exist on npm (renamed, misspelled, or unpublished?)`);
      continue;
    }

    const latestMeta = info.versions[info.latest];
    if (latestMeta?.deprecated) {
      addOld(ref, 'package-deprecated', `${ref.name} is deprecated: "${latestMeta.deprecated}"`);
    }

    if (!ref.version) continue;
    const pinned = info.versions[ref.version];
    if (!pinned) {
      add(ref, 'error', 'version-not-found', `${ref.name}@${ref.version} does not exist on npm (latest is ${info.latest})`);
      continue;
    }
    if (pinned.deprecated && !latestMeta?.deprecated) {
      addOld(ref, 'version-deprecated', `${ref.name}@${ref.version} is deprecated: "${pinned.deprecated}"`);
    }
    if (parseVersion(ref.version) && parseVersion(info.latest) && compareVersions(ref.version, info.latest) < 0) {
      const message = `${ref.name}@${ref.version} is behind latest ${info.latest}`;
      if (isBreakingBehind(ref.version, info.latest)) addOld(ref, 'version-behind', `${message} (breaking release)`);
      else add(ref, 'info', 'version-behind', message);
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

  // Before reporting a scoped package as missing, ask whether something else explains
  // it (see explainMissing). In a scope you listed yourself, an empty scope is never
  // an excuse: that's your own package, so a typo there stays an error.
  const listed = new Set(config.packageScopes ?? ['*']);
  const missing = names.filter((n) => n.startsWith('@') && infoByName.get(n)?.exists === false);
  const explained = new Map();
  const cache = new Map();
  await mapLimit(missing, 4, async (name) => {
    try {
      const why = await explainMissing(name, { scopeListed: listed.has(name.split('/')[0]), cache }, fetchImpl);
      if (why) explained.set(name, why);
    } catch (err) {
      problems.push(`could not double-check ${name}: ${err.message}`); // fall back to reporting it as missing
    }
  });

  return { findings: evaluateRefs(refs, infoByName, config.renames, explained), notes: problems, stats: { references: refs.length, packages: names.length } };
}
