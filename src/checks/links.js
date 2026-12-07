// links.js — find relative links to .md/.mdx files that point at nothing.
//
// Why only relative file links? Docusaurus (and most doc site generators) support
// two link styles:
//   [Install](./install.mdx)         file link: the generator resolves it to a page
//   [Install](/docs/getting-started) route link: depends on slugs, versions, plugins
//
// A file link can be checked exactly: does that file exist on disk? A route link
// can only be checked properly by building the site (`docusaurus build` already
// fails on broken route links when onBrokenLinks is "throw"). So we check what we
// can check with certainty and leave the rest to the tool that owns it.

import { access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';

// [text](target "optional title"). The text part allows one level of nested brackets.
const LINK = /\[(?:[^\[\]]|\[[^\]]*\])*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
// An inline code span opened by N backticks is closed only by exactly N backticks
// (CommonMark). So `` `[x](./a.md)` `` is one span. The \1 means "the same run of
// backticks as the opener", and the (?<!`)…(?!`) parts stop a longer run from matching.
const INLINE_CODE = /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g;

const exists = (p) => access(p).then(() => true, () => false);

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
      if (!/\.mdx?$/i.test(filePart)) continue; // only file links to docs
      links.push({ target, filePart, line: i + 1 });
    }
  });
  return links;
}

export async function checkLinks(docs) {
  const findings = [];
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
        findings.push({
          check: 'links',
          rule: 'broken-relative-link',
          severity: 'error',
          file: doc.file,
          line: link.line,
          message: `link target "${link.target}" does not exist`,
        });
      }
    }
  }
  return { findings, notes: [], stats: { links: checked } };
}
