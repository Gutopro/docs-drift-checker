// links.js — find relative links to files that point at nothing, and explain why.
//
// Why only relative file links? Docusaurus (and most doc site generators) support
// two link styles:
//   [Install](./install.mdx)         file link: the generator resolves it to a page
//   [Install](/docs/getting-started) route link: depends on slugs, versions, plugins
//
// A file link can be checked exactly: does that file exist on disk? That's true for
// any file, so links to images, .txt or source files are checked too. A link with
// no file extension ("./install") is treated as a route and skipped. A route link
// can only be checked properly by building the site (`docusaurus build` already
// fails on broken route links when onBrokenLinks is "throw"). So we check what we
// can check with certainty and leave the rest to the tool that owns it.

import { access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { explainMissingFile, pageOrigin } from '../history.js';

// [text](target "optional title"). The text part allows one level of nested brackets.
const LINK = /\[(?:[^\[\]]|\[[^\]]*\])*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
// An inline code span opened by N backticks is closed only by exactly N backticks
// (CommonMark). So `` `[x](./a.md)` `` is one span. The \1 means "the same run of
// backticks as the opener", and the (?<!`)…(?!`) parts stop a longer run from matching.
const INLINE_CODE = /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g;

const exists = (p) => access(p).then(() => true, () => false);
const toPosix = (p) => p.split(path.sep).join('/');

/**
 * Does git ignore this path? Docs sites often generate pages at build time (an API
 * reference built from a spec, say) and list them in .gitignore. A link to one is
 * correct on the live site even though the file isn't in the repository yet.
 * `git check-ignore` exits 0 if ignored, 1 if not, 128 if this isn't a git repo.
 */
export async function isGitIgnored(file) {
  // git must run inside the repository, so start from the nearest folder that exists.
  let cwd = path.dirname(file);
  while (!(await exists(cwd)) && path.dirname(cwd) !== cwd) cwd = path.dirname(cwd);
  return new Promise((resolve) => {
    execFile('git', ['check-ignore', '-q', path.relative(cwd, file)], { cwd }, (err) => resolve(!err));
  });
}

export function extractLinks(doc) {
  const links = [];
  doc.lines.forEach((text, i) => {
    if (doc.inCode[i]) return; // links inside code blocks are examples, not links
    const prose = text.replace(INLINE_CODE, (s) => ' '.repeat(s.length)); // same for `inline code`
    for (const m of prose.matchAll(LINK)) {
      const target = m[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue; // http:, mailto:, etc.
      if (target.startsWith('#') || target.startsWith('/')) continue; // anchors and site routes
      let filePart = target.split('#')[0].split('?')[0];
      try {
        filePart = decodeURI(filePart); // "my%20page.md" -> "my page.md"
      } catch {
        // malformed %-encoding: check the raw text as written
      }
      // Only links that name a file: it has an extension. "./install" and "./wallet/"
      // are routes on a docs site (the site generator turns them into page URLs).
      if (!/\.[a-z0-9]+$/i.test(filePart)) continue;
      links.push({ target, filePart, line: i + 1 });
    }
  });
  return links;
}

export async function checkLinks(docs) {
  const findings = [];
  const history = new Map(); // many links often point at the same missing file
  let checked = 0;
  for (const doc of docs) {
    for (const link of extractLinks(doc)) {
      checked++;
      const resolved = path.resolve(path.dirname(doc.file), link.filePart);
      if (!(await exists(resolved))) {
        if (await isGitIgnored(resolved)) {
          findings.push({
            check: 'links',
            rule: 'link-to-ignored-file',
            severity: 'info',
            file: doc.file,
            line: link.line,
            message: `link target "${link.target}" doesn't exist, but git ignores that path, so it's probably generated when the site is built`,
          });
          continue;
        }
        // Ask git what happened to the file: the answer usually says how to fix it.
        const past = await explainMissingFile(resolved, history);
        let message = `link target "${link.target}" does not exist`;
        let fixTo = past?.kind === 'moved' ? past.newPath : null;
        if (past?.kind === 'never') {
          // The target never existed here. Was the *page* moved, leaving the link
          // pointing relative to its old folder? Then say what it used to mean.
          const origin = await pageOrigin(path.resolve(doc.file), history);
          const meant = origin && path.resolve(path.dirname(origin.oldPath), link.filePart);
          const other = meant && meant !== resolved;
          const meantExists = other && (await exists(meant));
          const then = other && !meantExists ? await explainMissingFile(meant, history) : null;
          // Only blame the move if the link worked from the old folder: its target
          // exists now, or existed once. If it never existed there either (or git
          // can't tell), the move didn't break it, and saying so would mislead.
          if (meantExists || (then && then.kind !== 'never')) {
            const name = toPosix(path.relative(path.dirname(origin.oldPath), meant));
            message += `: this page was moved in ${origin.hash} (${origin.date}), and the link still points from its old folder, where it meant ${name}`;
            if (meantExists) fixTo = meant; // that file still exists: just fix the path
            else message += `, which was ${then.text}`;
            if (then?.kind === 'moved') fixTo = then.newPath;
          } else {
            message += `: ${past.text}`;
          }
        } else if (past) {
          message += `: ${past.text}`;
        }
        if (fixTo) {
          const fixed = toPosix(path.relative(path.dirname(path.resolve(doc.file)), fixTo));
          message += `. Link to "${fixed.startsWith('.') ? fixed : `./${fixed}`}" instead`;
        }
        findings.push({ check: 'links', rule: 'broken-relative-link', severity: 'error', file: doc.file, line: link.line, message });
      }
    }
  }
  return { findings, notes: [], stats: { links: checked } };
}
