// runtimes.js — check the Node.js version the docs promise against what the
// project actually tests and enforces.
//
// Docs say things like "Node.js 20+". The project decides the real floor elsewhere:
//   - CI workflows       .github/workflows/*.yml   (node-version: / matrix node: [...])
//   - package.json       "engines": { "node": ">=22" }
// (.nvmrc is deliberately ignored: it pins the version developers *prefer*, which
// is usually newer than the minimum, so comparing against it would cry wolf.)
// When the project raises its floor, the docs often keep the old number, because
// nobody greps prose for "20+". Learned from the Atum examples repo (Dec 2026): the
// root README said "Node.js 22+ is the floor; CI covers 22 and 24", while six other
// READMEs still said "Node.js 20+". See CASES.md.
//
// Two rules, both warnings (a reader on an untested version may still be fine):
//   runtime-below-tested   a doc promises a floor lower than the lowest version
//                          CI tests or engines allows
//   runtime-inconsistent   docs disagree with each other about the floor
//
// Docs sites are different. In a Docusaurus or Mintlify repo, CI and engines say
// what it takes to *build the website*, while the pages say what the *product being
// documented* needs (MetaMask builds on Node 24; its React Native SDK needs 22.11+).
// Comparing the two is apples to oranges, so on a docs site we only check the
// repo's own setup files (README, CONTRIBUTING, AGENTS... near the root), which
// really do describe building that repo. Learned from trial runs on the MetaMask,
// Stellar and Midnight docs (see CASES.md).
//
// We only read prose (not code blocks), and only clear "minimum" phrasing:
// "Node.js 20+", "Node 20 or later", "Node.js >= 20", "Node.js v20.x or newer".
// "Requires Node.js 20" alone is ambiguous (exactly 20? at least 20?) so we skip it.

import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const NODE = String.raw`\bnode(?:\.?js)?`;
const VER = String.raw`v?(\d{1,2})(?:\.(?:x|\d+))*`;
const CLAIM_PATTERNS = [
  new RegExp(`${NODE}\\W{0,4}(?:version\\s+)?${VER}\\s*\\+`, 'gi'), // Node.js 20+, **Node.js 20+**
  new RegExp(`${NODE}\\W{0,4}(?:version\\s+)?${VER}\\s+(?:or|and)\\s+(?:later|newer|higher|above|up)\\b`, 'gi'),
  new RegExp(`${NODE}\\W{0,4}(?:version\\s+)?(?:>=|≥|at least\\s+)\\s*${VER}`, 'gi'),
];

/** Every minimum-version claim in the prose: [{ file, line, major, text }]. */
export function extractRuntimeClaims(docs) {
  const claims = [];
  for (const doc of docs) {
    doc.lines.forEach((line, i) => {
      if (doc.inCode[i]) return;
      const seen = new Set();
      for (const re of CLAIM_PATTERNS) {
        for (const m of line.matchAll(re)) {
          const major = Number(m[1]);
          if (major < 4 || seen.has(m.index)) continue; // "Node 1+" is not a version claim
          seen.add(m.index);
          claims.push({ file: doc.file, line: i + 1, major, text: m[0].replace(/\*/g, '').trim() });
        }
      }
    });
  }
  return claims;
}

/** Lowest major version in an engines range like ">=20.11", "^20 || >=22", "20.x". */
export function minMajorFromRange(range) {
  const majors = [...String(range).matchAll(/(?:^|[\s|>=^~v])(\d{1,2})(?=[.\sx]|$)/g)].map((m) => Number(m[1]));
  return majors.length ? Math.min(...majors) : null;
}

/** Node majors a GitHub Actions workflow tests, read loosely from its YAML text. */
export function nodeVersionsFromWorkflow(yaml) {
  const majors = new Set();
  const add = (s) => {
    for (const m of String(s).matchAll(/(?<![\w.$])['"]?v?(\d{1,2})(?:\.(?:x|\d+))*['"]?(?![\w])/g)) majors.add(Number(m[1]));
  };
  for (const line of yaml.split(/\r?\n/)) {
    if (/\$\{\{/.test(line) && !/\{\s*node/.test(line)) continue; // node-version: ${{ matrix.node }} points elsewhere
    // node-version: 22 | node: [20, 22] | node-version: ['18.x', '20.x'] | - { node: '22', npm: '10' }
    const m = line.match(/\b(?:node|node-version|node_version)\s*:\s*(\[[^\]]*\]|['"]?[\w.]+['"]?)/);
    if (m && !/lts|latest|current/i.test(m[1])) add(m[1]);
  }
  return [...majors].sort((a, b) => a - b);
}

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

/** The project root: nearest folder at or above `start` that holds .git or package.json. */
export async function findProjectRoot(start) {
  let dir = path.resolve(start);
  if (!(await stat(dir).catch(() => null))?.isDirectory()) dir = path.dirname(dir);
  for (;;) {
    if ((await exists(path.join(dir, '.git'))) || (await exists(path.join(dir, 'package.json')))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * What the project itself says: [{ source, major }].
 * CI is one entry: the lowest version across *all* workflows, because a release
 * workflow that runs only on 22 doesn't mean a test matrix covering 18-22 is wrong.
 */
export async function readRuntimeTruth(root) {
  const truth = [];
  const wfDir = path.join(root, '.github', 'workflows');
  const ci = new Set();
  for (const name of await readdir(wfDir).catch(() => [])) {
    if (!/\.ya?ml$/.test(name)) continue;
    for (const v of nodeVersionsFromWorkflow(await readFile(path.join(wfDir, name), 'utf8'))) ci.add(v);
  }
  if (ci.size) {
    const versions = [...ci].sort((a, b) => a - b);
    truth.push({ source: `CI tests Node ${versions.join(', ')} (.github/workflows)`, major: versions[0] });
  }
  try {
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    const major = pkg.engines?.node ? minMajorFromRange(pkg.engines.node) : null;
    if (major) truth.push({ source: `package.json engines.node is "${pkg.engines.node}"`, major });
  } catch {
    // no package.json, or not JSON: nothing to learn here
  }
  return truth;
}

const DOCS_SITE_MARKERS = [
  'docusaurus.config.js', 'docusaurus.config.ts', 'docusaurus.config.mjs',
  'docs.json', 'mint.json', 'mkdocs.yml', 'book.toml', 'antora.yml',
];

/** Is this repo a docs website (as opposed to code with docs beside it)? */
export async function isDocsSite(root) {
  for (const name of DOCS_SITE_MARKERS) if (await exists(path.join(root, name))) return true;
  return false;
}

/** README/CONTRIBUTING/AGENTS-style files at the root (or one folder down). */
export function isRepoSetupFile(file, root) {
  const rel = path.relative(root, path.resolve(file));
  return /^(readme|contributing|agents|claude|development|setup|building)\.mdx?$/i.test(path.basename(rel)) &&
    rel.split(path.sep).length <= 2;
}

export async function checkRuntimes(docs, config) {
  const root = config.runtimeRoot ?? (await findProjectRoot(config.include?.[0] ?? '.'));
  const docsSite = root ? await isDocsSite(root) : false;
  const inScope = docsSite ? docs.filter((d) => isRepoSetupFile(d.file, root)) : docs;
  const claims = extractRuntimeClaims(inScope);
  if (!claims.length) return { findings: [], notes: [], stats: { claims: 0, docsSite } };

  const truth = root ? await readRuntimeTruth(root) : [];
  const findings = [];

  // Rule 1: a doc promises less than the project tests or enforces.
  // The floor is the *highest* of the minimums: if CI starts at 22, a reader on 20
  // is untested even if engines still says >=20.
  if (truth.length) {
    const floor = Math.max(...truth.map((t) => t.major));
    const why = truth.filter((t) => t.major === floor).map((t) => t.source).join('; ');
    for (const c of claims.filter((c) => c.major < floor)) {
      findings.push({
        check: 'runtimes',
        rule: 'runtime-below-tested',
        severity: 'warning',
        file: c.file,
        line: c.line,
        message: `Docs say "${c.text}", but nothing tests or allows Node below ${floor}: ${why}`,
      });
    }
  }

  // Rule 2: docs disagree with each other. Report each claim below the highest
  // stated floor (skipping ones rule 1 already flagged), pointing at the claim
  // that disagrees, so the reader can see both sides.
  const highest = claims.reduce((a, b) => (b.major > a.major ? b : a));
  const flagged = new Set(findings.map((f) => `${f.file}:${f.line}`));
  for (const c of claims) {
    if (c.major >= highest.major || flagged.has(`${c.file}:${c.line}`)) continue;
    findings.push({
      check: 'runtimes',
      rule: 'runtime-inconsistent',
      severity: 'warning',
      file: c.file,
      line: c.line,
      message: `Docs say "${c.text}", but ${highest.file}:${highest.line} says "${highest.text}"`,
    });
  }

  return {
    findings,
    notes: truth.length || !root ? [] : [`no CI workflow or engines field found under ${root}; only comparing docs with each other`],
    stats: { claims: claims.length, docsSite, truth: truth.map((t) => t.source) },
  };
}
