// scan.js — find documentation files and break them into pieces the checks can use.
//
// Every check needs the same raw material: "which files exist, what lines do they
// have, and which lines are inside code blocks?" Doing that once here keeps each
// check small and focused on its own job.

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const DOC_EXTENSIONS = new Set(['.md', '.mdx']);

/**
 * Recursively collect every .md/.mdx file under `roots`, skipping excluded folders.
 *
 * We write our own small directory walker instead of pulling in a glob library.
 * It is ~20 lines, has no dependencies, and you can read all of it.
 */
export async function findDocFiles(roots, exclude = []) {
  const isExcluded = makeMatcher(exclude);
  const found = [];

  async function walk(dir) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      // A root given on the command line might be a single file, not a folder.
      if (err.code === 'ENOTDIR' && DOC_EXTENSIONS.has(path.extname(dir))) {
        found.push(dir);
        return;
      }
      throw err;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (isExcluded(entry.name, full)) continue;
      if (entry.isDirectory()) await walk(full);
      else if (DOC_EXTENSIONS.has(path.extname(entry.name))) found.push(full);
    }
  }

  for (const root of roots) {
    try {
      await walk(root);
    } catch (err) {
      // A folder named in config can disappear when docs get reorganised. Warn and
      // keep going: one stale config entry shouldn't stop every other check.
      if (err.code !== 'ENOENT') throw err;
      console.error(`docs-drift: warning: "${root}" does not exist, skipping`);
    }
  }
  return found.sort(); // sorted = deterministic output, which makes diffs and tests stable
}

/**
 * Turn exclude patterns into one test function. Two kinds of pattern:
 *   "node_modules", "_*"   no slash: matched against each file/folder *name*
 *   "docs/relnotes"        has a slash: matched against the end of the *path*
 * "*" matches anything except "/". That's a small, predictable subset of glob syntax.
 */
export function makeMatcher(patterns) {
  const toRegex = (p) =>
    new RegExp(
      (p.includes('/') ? '(^|/)' : '^') +
        p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') +
        '$',
    );
  const rules = patterns.map((p) => ({ byPath: p.includes('/'), re: toRegex(p.replace(/\/+$/, '')) }));
  return (name, fullPath) => {
    const posix = fullPath.split(path.sep).join('/');
    return rules.some((r) => r.re.test(r.byPath ? posix : name));
  };
}

/**
 * Parse one Markdown file into:
 *   - lines:      the raw text, split by line (line N is lines[N-1])
 *   - inCode:     inCode[i] is true if line i (0-based) is inside a fenced code block
 *   - codeBlocks: [{ lang, startLine, content }] for every fenced block
 *
 * Fenced code blocks look like:
 *
 *   ```compact            <- opening fence: 3+ backticks (or ~), then an "info string"
 *   circuit foo(): [] {}
 *   ```                   <- closing fence: same character, at least as many of them
 *
 * That closing rule is in the CommonMark spec. It is why a ```` (4-backtick) block
 * can safely contain ``` lines inside it, and we follow it so we don't get confused.
 */
export function parseMarkdown(text) {
  const lines = text.split(/\r?\n/);
  const inCode = new Array(lines.length).fill(false);
  const codeBlocks = [];

  let open = null; // { char, length, lang, startLine, body: [] } while inside a block

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Fences may be indented up to 3 spaces (more than that is an indented code block).
    const fence = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);

    if (!open) {
      if (fence) {
        const info = fence[2].trim();
        open = {
          char: fence[1][0],
          length: fence[1].length,
          lang: info.split(/\s+/)[0].toLowerCase(), // "ts title=x.ts" -> "ts"
          meta: info.split(/\s+/).slice(1).join(' '), // "ts title=x.ts" -> "title=x.ts"
          startLine: i + 1, // humans count lines from 1
          body: [],
        };
        inCode[i] = true;
      }
      continue;
    }

    // We are inside a block: is this the matching closing fence?
    inCode[i] = true;
    const closes =
      fence &&
      fence[1][0] === open.char &&
      fence[1].length >= open.length &&
      fence[2].trim() === '';
    if (closes) {
      codeBlocks.push({ lang: open.lang, meta: open.meta, startLine: open.startLine, content: open.body.join('\n') });
      open = null;
    } else {
      open.body.push(line);
    }
  }

  // An unclosed fence runs to the end of the file (CommonMark behaviour).
  if (open) codeBlocks.push({ lang: open.lang, meta: open.meta, startLine: open.startLine, content: open.body.join('\n') });

  return { lines, inCode, codeBlocks };
}

/** Read and parse every file. Returns [{ file, lines, inCode, codeBlocks }]. */
export async function loadDocs(files) {
  return Promise.all(
    files.map(async (file) => ({ file, ...parseMarkdown(await readFile(file, 'utf8')) })),
  );
}
