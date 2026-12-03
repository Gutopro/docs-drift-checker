// semver.js — just enough Semantic Versioning to compare two versions.
//
// A semver version is MAJOR.MINOR.PATCH with an optional -prerelease tag:
//   1.4.2        normal release
//   2.0.0-rc.1   a release candidate that comes *before* 2.0.0
//
// The rules we need:
//   - compare MAJOR, then MINOR, then PATCH as numbers (so 0.10.0 > 0.9.0;
//     comparing them as strings would get this wrong)
//   - a prerelease is lower than the same version without one (2.0.0-rc.1 < 2.0.0)
//   - a "breaking" change is a MAJOR bump, or a MINOR bump while MAJOR is 0, because
//     semver treats the whole 0.x range as unstable.

export function parseVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(v ?? '');
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ?? null };
}

function comparePre(a, b) {
  if (a === b) return 0;
  if (a === null) return 1; // release > prerelease
  if (b === null) return -1;
  // Compare dot-separated identifiers: numeric ones as numbers, others as text.
  const pa = a.split('.');
  const pb = b.split('.');
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i] === undefined) return -1;
    if (pb[i] === undefined) return 1;
    const na = /^\d+$/.test(pa[i]);
    const nb = /^\d+$/.test(pb[i]);
    if (na && nb && +pa[i] !== +pb[i]) return +pa[i] < +pb[i] ? -1 : 1;
    if (na !== nb) return na ? -1 : 1;
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

/** Returns -1 if a < b, 0 if equal, 1 if a > b. */
export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  for (const k of ['major', 'minor', 'patch']) {
    if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  }
  return comparePre(x.pre, y.pre);
}

/** Is `older` behind `newer` by a breaking release? */
export function isBreakingBehind(older, newer) {
  const a = parseVersion(older);
  const b = parseVersion(newer);
  if (a.major !== b.major) return a.major < b.major;
  if (a.major === 0) return a.minor < b.minor;
  return false;
}
