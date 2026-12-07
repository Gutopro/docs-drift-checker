import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdown } from '../src/scan.js';
import { checkPackages, whyIntentional } from '../src/checks/packages.js';
import { dropIgnored } from '../src/ignore.js';

// One deprecated package, @acme/old, with a newer major version out.
const fakeFetch = async (url) => {
  const ok = url.endsWith('/@acme%2fold');
  const body = { 'dist-tags': { latest: '2.0.0' }, versions: { '1.0.0': {}, '2.0.0': { deprecated: 'use @acme/new' } } };
  return { ok, status: ok ? 200 : 404, json: async () => body };
};
const scan = async (file, lines) => {
  const doc = { file, ...parseMarkdown(lines.join('\n')) };
  return (await checkPackages([doc], { packageScopes: ['@acme'], installCommands: false }, { fetchImpl: fakeFetch })).findings;
};
const summary = (findings) => findings.map((f) => `${f.line}:${f.severity}`);

test('telling readers to install or import a deprecated package stays a warning', async () => {
  const findings = await scan('docs/guide.md', ['```bash', 'npm install @acme/old', '```', 'Run `npm install @acme/old` too.']);
  assert.deepEqual(summary(findings), ['2:warning', '4:warning']);
});

test('naming it in a sentence, or on a line that discusses the change, is info', async () => {
  const findings = await scan('docs/guide.md', [
    'Some older apps use @acme/old.', // prose: named, not installed
    '```bash',
    'npm uninstall @acme/old', // code, but removing it
    '```',
  ]);
  assert.deepEqual(summary(findings), ['1:info', '3:info']);
  assert.match(findings[0].message, /named in text/);
  assert.match(findings[1].message, /already discusses/);
});

test('on a migration page, old packages are the topic: info', async () => {
  const findings = await scan('docs/migration-guides/v2.md', ['```bash', 'npm install @acme/old@1.0.0', '```']);
  assert.ok(findings.length > 0);
  assert.ok(findings.every((f) => f.severity === 'info'));
});

test('whyIntentional returns null for a plain install line in code', () => {
  assert.equal(whyIntentional({ file: 'docs/a.md', text: 'npm install @acme/old', inCode: true }), null);
});

test('docs-drift-ignore comments hide one finding, in Markdown or MDX style', () => {
  const lines = [
    '<!-- docs-drift-ignore-next-line -->',
    'npm install @acme/old@1.0.0',
    'npm install @acme/old@1.0.0  # docs-drift-ignore-line',
    '{/* docs-drift-ignore-next-line */}',
    'npm install @acme/old@1.0.0',
    'npm install @acme/old@1.0.0',
  ];
  const docs = [{ file: 'a.mdx', lines }];
  const findings = [2, 3, 5, 6].map((line) => ({ file: 'a.mdx', line, severity: 'warning' }));
  assert.deepEqual(dropIgnored(findings, docs).map((f) => f.line), [6]);
});
