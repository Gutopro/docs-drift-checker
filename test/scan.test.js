import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdown, findDocFiles, makeMatcher } from '../src/scan.js';

test('parseMarkdown finds fenced blocks with language, meta, and 1-based start line', () => {
  const { codeBlocks, inCode } = parseMarkdown('text\n```ts title="a.ts"\nconst x = 1;\n```\nafter');
  assert.equal(codeBlocks.length, 1);
  assert.deepEqual(codeBlocks[0], { lang: 'ts', meta: 'title="a.ts"', startLine: 2, content: 'const x = 1;' });
  assert.deepEqual(inCode, [false, true, true, true, false]);
});

test('a longer fence is not closed by a shorter one (CommonMark rule)', () => {
  const md = ['````md', '```js', 'inner', '```', '````'].join('\n');
  const { codeBlocks } = parseMarkdown(md);
  assert.equal(codeBlocks.length, 1);
  assert.equal(codeBlocks[0].content, '```js\ninner\n```');
});

test('tilde fences and unclosed fences are handled', () => {
  assert.equal(parseMarkdown('~~~py\nx\n~~~').codeBlocks[0].lang, 'py');
  const unclosed = parseMarkdown('```sh\necho hi');
  assert.equal(unclosed.codeBlocks[0].content, 'echo hi');
});

test('makeMatcher: bare names match any segment, paths match path suffixes, * is a wildcard', () => {
  const m = makeMatcher(['node_modules', '_*', 'docs/relnotes']);
  assert.ok(m('node_modules', 'a/node_modules'));
  assert.ok(m('_develop', 'docs/_develop'));
  assert.ok(m('relnotes', 'repo/docs/relnotes'));
  assert.ok(!m('relnotes', 'repo/other/relnotes'));
  assert.ok(!m('guides', 'docs/guides'));
});

test('findDocFiles walks folders, keeps .md/.mdx, and sorts the result', async () => {
  const files = await findDocFiles(['test/fixtures/docs']);
  assert.deepEqual(files, ['test/fixtures/docs/guides/install.mdx', 'test/fixtures/docs/index.md']);
});
