import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdown } from '../src/scan.js';
import { checkSamples, extractSamples, summarizeCompilerError } from '../src/checks/samples.js';

// `node --check` is a real syntax checker that every machine running these tests
// already has, so the samples check is tested end to end with no fakes.
const md = [
  '```js',
  'const ok = 1;',
  '```',
  '```javascript',
  'const broken = (1, 2;',
  '```',
  '```js nocompile',
  'meant to fail',
  '```',
  '```python',
  'print("not picked by the js rule")',
  '```',
].join('\n');
const docs = [{ file: 'guide.md', ...parseMarkdown(md) }];
const jsRule = { lang: ['js', 'javascript'], command: 'node --check {file}', ext: '.mjs' };

test('samples: picks blocks by language, skipping nocompile', () => {
  assert.deepEqual(extractSamples(docs, jsRule).map((s) => s.line), [1, 4]);
});

test('samples: "requires" keeps only matching blocks (how fragments are skipped)', () => {
  assert.deepEqual(extractSamples(docs, { ...jsRule, requires: 'const ok' }).map((s) => s.line), [1]);
});

test('samples: a real checker reports only the broken block', async () => {
  const { findings, stats } = await checkSamples(docs, { samples: [jsRule] });
  assert.equal(stats.js, 2);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].line, 4);
  assert.match(findings[0].message, /SyntaxError/);
  assert.doesNotMatch(findings[0].message, /docs-drift-/); // no temp folder names
});

test('samples: a checker that is not installed is skipped with a note, not failed', async () => {
  const { findings, notes } = await checkSamples(docs, { samples: [{ lang: 'js', command: 'no-such-checker-zz9 {file}' }] });
  assert.equal(findings.length, 0);
  assert.match(notes[0], /not found on PATH/);
});

test('summarizeCompilerError: an "XError: why" line stands alone', () => {
  assert.equal(summarizeCompilerError('File "x", line 2\nSyntaxError: invalid syntax\n'), 'SyntaxError: invalid syntax');
});
