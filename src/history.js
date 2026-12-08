// history.js — ask git what happened to a file that a link points to.
//
// "This link is broken" tells you there's a problem. "This page was moved to X" or
// "this page was deleted on purpose in commit abc: 'Remove docs for a feature that
// doesn't exist'" tells you the fix. Learned from AnchorKit, where every broken link
// had to be traced by hand with git log before it could be fixed correctly.

import { execFile } from 'node:child_process';
import { access } from 'node:fs/promises';
import path from 'node:path';

const exists = (p) => access(p).then(() => true, () => false);

// Run git and return its output, or null if it failed (not a repo, git missing...).
const git = (args, cwd) =>
  new Promise((resolve) => {
    execFile('git', args, { cwd, maxBuffer: 4 * 1024 * 1024 }, (err, out) => resolve(err ? null : out.trim()));
  });

const toPosix = (p) => p.split(path.sep).join('/');

/**
 * Explain why `file` (an absolute path) doesn't exist, using the repository's history.
 * Returns null if git can't say, or { kind, text, newPath? } where kind is:
 *   "moved"    renamed to newPath (an absolute path that exists now)
 *   "deleted"  removed in a commit; text includes the commit's message
 *   "never"    the path never existed in the repository's history
 * Results are cached per path, because many links often point at the same file.
 */
export async function explainMissingFile(file, cache = new Map(), depth = 0) {
  if (cache.has(file)) return cache.get(file);
  const answer = explain(file, cache, depth);
  cache.set(file, answer);
  return answer;
}

async function explain(file, cache, depth) {
  let cwd = path.dirname(file);
  while (!(await exists(cwd)) && path.dirname(cwd) !== cwd) cwd = path.dirname(cwd);
  const top = await git(['rev-parse', '--show-toplevel'], cwd);
  if (!top) return null;
  const rel = toPosix(path.relative(top, file));

  // The last commit that removed this path. A rename shows up here too, as a
  // removal, because the history is limited to this one path.
  const log = await git(['log', '-1', '--format=%h%x09%ad%x09%s', '--date=short', '--diff-filter=D', '--', rel], top);
  if (!log) {
    // A shallow clone (git clone --depth 1) has no history, so "never existed"
    // would be a guess. Say nothing rather than something possibly wrong.
    const shallow = await git(['rev-parse', '--is-shallow-repository'], top);
    return shallow === 'false' ? { kind: 'never', text: 'it has never existed in this repository (a typo, a page that was never added, or a link written for another repository this page is copied from?)' } : null;
  }
  const [hash, date, subject] = log.split('\t');

  // Was that removal really a move? Look at the whole commit with rename detection.
  const changes = await git(['show', '--format=', '--name-status', '-M', hash], top);
  const move = changes?.split('\n').map((l) => l.split('\t')).find((c) => c[0].startsWith('R') && c[1] === rel);
  if (move) {
    const newPath = path.join(top, move[2]);
    const where = `moved to ${move[2]} in ${hash} (${date})`;
    if (await exists(newPath)) return { kind: 'moved', newPath, text: where };
    // Moved, and then the new location went too: follow the trail a few steps.
    const later = depth < 3 ? await explainMissingFile(newPath, cache, depth + 1) : null;
    return { kind: later?.kind ?? 'deleted', newPath: later?.newPath, text: later ? `${where}, then ${later.text}` : where };
  }
  return { kind: 'deleted', text: `deleted in ${hash} (${date}): "${subject}"` };
}

/**
 * Where did this page live before its last move? Returns { oldPath, hash, date }
 * (oldPath absolute), or null if it was never moved. Learned from AnchorKit and
 * from Midnight #1753: a relative link is written for the page's location at the
 * time. When the page moves, the same link text points somewhere else.
 */
export async function pageOrigin(file, cache = new Map()) {
  const key = `origin:${file}`;
  if (!cache.has(key)) cache.set(key, findOrigin(file));
  return cache.get(key);
}

async function findOrigin(file) {
  const cwd = path.dirname(file);
  const top = await git(['rev-parse', '--show-toplevel'], cwd);
  if (!top) return null;
  const rel = toPosix(path.relative(top, file));
  const out = await git(['log', '--follow', '--diff-filter=R', '--name-status', '--format=%h%x09%ad', '--date=short', '-1', '--', rel], top);
  if (!out) return null;
  const [head, , move] = out.split('\n');
  const [hash, date] = head.split('\t');
  const old = move?.split('\t')[1];
  return old ? { oldPath: path.join(top, old), hash, date } : null;
}
