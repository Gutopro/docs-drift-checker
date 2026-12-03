import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDocFiles, loadDocs, parseMarkdown } from '../src/scan.js';
import { checkLinks, extractLinks } from '../src/checks/links.js';
import { extractContracts, summarizeCompilerError } from '../src/checks/compact.js';
import { formatAnnotations } from '../src/report.js';

const docs = await loadDocs(await findDocFiles(['test/fixtures/docs']));

test('only the genuinely broken relative link is reported', async () => {
  const { findings, stats } = await checkLinks(docs);
  assert.equal(stats.links, 3); // install.mdx, nope.mdx, ../index.md (code, inline code, routes, URLs skipped)
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /nope\.mdx#intro/);
  assert.equal(findings[0].line, 3);
});

test('links inside double-backtick inline code are ignored (CommonMark code spans)', () => {
  const doc = { file: 'x.md', ...parseMarkdown('Example: `` `[x](./ghost.md)` `` and a [real](./real.md) link.') };
  assert.deepEqual(extractLinks(doc).map((l) => l.target), ['./real.md']);
});

test('compact: blocks marked docs-drift-ignore are not compiled', () => {
  assert.equal(extractContracts(docs).length, 0);
});

test('compact: compiler output becomes "where: why" without temp file names', () => {
  const out = 'Exception: 17.compact line 1 char 1:\n  language version 0.23.0 mismatch\n';
  assert.equal(summarizeCompilerError(out), 'line 1 char 1: language version 0.23.0 mismatch');
});

test('GitHub annotations escape newlines and skip info findings', () => {
  const text = formatAnnotations([
    { severity: 'error', rule: 'r', file: 'a.md', line: 3, message: 'two\nlines 100%' },
    { severity: 'info', rule: 'r', file: 'a.md', line: 4, message: 'hidden' },
  ]);
  assert.equal(text, '::error file=a.md,line=3,title=docs-drift r::two%0Alines 100%25');
});
