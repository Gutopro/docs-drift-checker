import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseMarkdown } from '../src/scan.js';
import {
  checkRuntimes,
  extractRuntimeClaims,
  minMajorFromRange,
  nodeVersionsFromWorkflow,
} from '../src/checks/runtimes.js';

const doc = (file, text) => ({ file, ...parseMarkdown(text) });

test('runtimes: reads minimum-version phrasing from prose, not code blocks', () => {
  const d = doc('a.md', [
    '- **Node.js 20+** — includes npm.',
    'Requires Node 18 or later.',
    'Use Node.js >= 16 for the CLI.',
    'Tested with Node.js v22.x or newer.',
    'Requires Node.js 20.', // ambiguous: skipped
    '```bash',
    'nvm install node 14+',
    '```',
  ].join('\n'));
  assert.deepEqual(extractRuntimeClaims([d]).map((c) => [c.line, c.major]), [[1, 20], [2, 18], [3, 16], [4, 22]]);
});

test('runtimes: engines ranges and CI matrices become major versions', () => {
  assert.equal(minMajorFromRange('>=20.11.0'), 20);
  assert.equal(minMajorFromRange('^18 || >=22'), 18);
  assert.deepEqual(nodeVersionsFromWorkflow([
    'strategy:',
    '  matrix:',
    '    include:',
    "      - { node: '22', npm: '10' }",
    "      - { node: '24', npm: '11' }",
    'steps:',
    '  - uses: actions/setup-node@v4',
    '    with:',
    '      node-version: ${{ matrix.node }}',
  ].join('\n')), [22, 24]);
  assert.deepEqual(nodeVersionsFromWorkflow("node-version: ['18.x', '20.x']\nnode-version: lts/*"), [18, 20]);
});

// Regression case from the Atum examples repo (CASES.md): the root README raised the
// floor to 22 and CI tests 22 and 24, but the per-app READMEs still said 20+.
test('runtimes: Atum case — docs promising Node 20 when CI starts at 22', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'docs-drift-runtimes-'));
  await mkdir(path.join(root, '.github', 'workflows'), { recursive: true });
  await writeFile(path.join(root, 'package.json'), '{"name":"x"}');
  await writeFile(
    path.join(root, '.github', 'workflows', 'ci.yml'),
    "jobs:\n  test:\n    strategy:\n      matrix:\n        include:\n          - { node: '22', npm: '10' }\n          - { node: '24', npm: '11' }\n",
  );
  const docs = [
    doc(path.join(root, 'README.md'), '**Node.js 22+** is the floor; CI covers 22 and 24.'),
    doc(path.join(root, 'app', 'README.md'), '- **Node.js 20+** — includes npm.'),
  ];
  const { findings } = await checkRuntimes(docs, { include: [root] });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule, 'runtime-below-tested');
  assert.equal(findings[0].severity, 'warning');
  assert.match(findings[0].file, /app/);
  assert.match(findings[0].message, /nothing tests or allows Node below 22: CI tests Node 22, 24/);
});

test('runtimes: with no CI or engines, docs that disagree are still flagged', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'docs-drift-runtimes-'));
  await writeFile(path.join(root, 'package.json'), '{"name":"x"}');
  const docs = [doc('a.md', 'Node.js 22+'), doc('b.md', 'Node 18 or later'), doc('c.md', 'Node.js 22+ again')];
  const { findings } = await checkRuntimes(docs, { include: [root] });
  assert.deepEqual(findings.map((f) => [f.file, f.rule]), [['b.md', 'runtime-inconsistent']]);
  assert.match(findings[0].message, /a\.md:1 says "Node\.js 22\+"/);
});

test('runtimes: a doc floor at or above what CI tests is fine', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'docs-drift-runtimes-'));
  await writeFile(path.join(root, 'package.json'), '{"name":"x","engines":{"node":">=20"}}');
  const { findings } = await checkRuntimes([doc('a.md', 'Node.js 20+'), doc('b.md', 'Node.js 20+')], { include: [root] });
  assert.equal(findings.length, 0);
});

// Learned from MetaMask/Stellar/Midnight trial runs: on a docs site, CI and engines
// describe building the website, not the SDKs the pages document.
test('runtimes: on a docs site, only the repo setup files are compared', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'docs-drift-runtimes-'));
  await writeFile(path.join(root, 'package.json'), '{"name":"site","engines":{"node":"24.x"}}');
  await writeFile(path.join(root, 'docusaurus.config.js'), 'export default {};');
  const docs = [
    doc(path.join(root, 'sdk', 'react-native.mdx'), 'You need Node.js 22.11 or later.'), // product requirement: fine
    doc(path.join(root, 'README.md'), 'To build this site you need Node.js 20+.'), // repo setup: stale
  ];
  const { findings } = await checkRuntimes(docs, { include: [root] });
  assert.deepEqual(findings.map((f) => path.basename(f.file)), ['README.md']);
});
