import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDocFiles, loadDocs } from '../src/scan.js';
import { extractPackageRefs, extractInstallRefs, checkPackages, applyRename } from '../src/checks/packages.js';
import { parseMarkdown } from '../src/scan.js';
import { compareVersions, isBreakingBehind } from '../src/semver.js';

// A fake npm registry. Tests that hit the real network are slow and flaky,
// and their results change whenever someone publishes. A fake makes every run identical.
const REGISTRY = {
  '@acme/widget': {
    'dist-tags': { latest: '2.1.0' },
    versions: { '1.0.0': { deprecated: 'security issue, upgrade' }, '2.1.0': {} },
  },
  '@acme/old-thing': { 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': { deprecated: 'use @acme/new-thing' } } },
  '@acme/sdk-core': { 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': {} } },
};
const fakeFetch = async (url) => {
  if (url.includes('/-/v1/search')) {
    // The fake npm search knows one scope: @acme. Any other scope has no packages.
    const scope = new URL(url).searchParams.get('text').replace('scope:', '');
    return { ok: true, status: 200, json: async () => ({ total: scope === 'acme' ? 3 : 0 }) };
  }
  const name = decodeURIComponent(url.split('/').pop());
  const body = REGISTRY[name];
  return { status: body ? 200 : 404, ok: !!body, json: async () => body };
};

const docs = await loadDocs(await findDocFiles(['test/fixtures/docs']));
const config = { packageScopes: ['@acme'], renames: { '@acme/sdk-': '@acme-new/sdk-' } };

test('extracts refs from prose, install commands, and package.json, with versions', () => {
  const refs = extractPackageRefs(docs, ['@acme']).map((r) => `${r.name}@${r.version}`);
  assert.deepEqual(refs.sort(), [
    '@acme/gone@null',
    '@acme/old-thing@null',
    '@acme/sdk-core@null',
    '@acme/widget@1.0.0',
    '@acme/widget@2.1.0',
  ]);
});

test('reports not-found, deprecated, renamed, and outdated pins', async () => {
  const { findings } = await checkPackages(docs, config, { fetchImpl: fakeFetch });
  const rules = findings.map((f) => `${f.rule}:${f.package}`).sort();
  assert.deepEqual(rules, [
    'package-deprecated:@acme/old-thing',
    'package-not-found:@acme/gone',
    'package-renamed:@acme/sdk-core',
    'version-behind:@acme/widget', // 1.0.0 -> 2.1.0 is a breaking (major) bump
    'version-deprecated:@acme/widget',
  ]);
  assert.equal(findings.find((f) => f.rule === 'version-behind').severity, 'warning');
});

test('ignorePackages supports wildcards', async () => {
  const { findings } = await checkPackages(docs, { ...config, ignorePackages: ['@acme/*'] }, { fetchImpl: fakeFetch });
  assert.equal(findings.length, 0);
});

test('"*" checks every scope, but not emails, URLs, or @/ path aliases', () => {
  const doc = { file: 'x.md', ...parseMarkdown([
    'Use @acme/widget and @other-co/tool@1.2.0.',
    'Mail me@example.com/x, see https://npmjs.com/package/@ghost/pkg, import x from "@/components".',
  ].join('\n')) };
  assert.deepEqual(extractPackageRefs([doc], ['*']).map((r) => `${r.name}@${r.version}`), ['@acme/widget@null', '@other-co/tool@1.2.0']);
});

test('unscoped names are trusted only in install commands inside code', () => {
  const doc = { file: 'x.md', ...parseMarkdown([
    'Run `npm install express@4.0.0 left-pad` first.', // inline code: yes
    'React to the change, then npm install nothing.', // prose: no
    '```bash',
    'npm i -D typescript ./local @acme/scoped && yarn add react@^17.0.2',
    'pnpm add <package-name> $PKG git+https://x.git',
    'npx tsc', // npx takes a command name, not a package name: skipped
    '```',
  ].join('\n')) };
  assert.deepEqual(extractInstallRefs(doc).map((r) => `${r.name}@${r.version}:${r.line}`), [
    'express@4.0.0:1',
    'left-pad@null:1',
    'typescript@null:4',
    'react@17.0.2:4',
  ]);
});

test('with "*", a scope that has no npm packages is a likely alias: info, not error', async () => {
  const doc = { file: 'x.mdx', ...parseMarkdown([
    "import Tiles from '@site/src/components/Tiles';", // Docusaurus alias: scope not on npm
    'npm install @acme/gone', // real scope, missing package: still an error
  ].join('\n')) };
  const { findings } = await checkPackages([doc], { packageScopes: ['*'] }, { fetchImpl: fakeFetch });
  assert.deepEqual(findings.map((f) => `${f.severity}:${f.rule}:${f.package}`), [
    'info:scope-not-on-npm:@site/src',
    'error:package-not-found:@acme/gone',
  ]);
});

test('a scope you list yourself is trusted: a missing package there stays an error', async () => {
  const doc = { file: 'x.md', ...parseMarkdown('Use @site/src.') };
  const { findings } = await checkPackages([doc], { packageScopes: ['@site'] }, { fetchImpl: fakeFetch });
  assert.equal(findings[0].rule, 'package-not-found');
});

test('only a full x.y.z is a pinned version: "@11" and "@0.7.x" are ranges', () => {
  const doc = { file: 'x.md', ...parseMarkdown('Use @acme/a@11, @acme/b@0.7.x, @acme/c@1.2.3. And @acme/d@2.0.0-rc.1') };
  assert.deepEqual(extractPackageRefs([doc], ['@acme']).map((r) => `${r.name}@${r.version}`),
    ['@acme/a@null', '@acme/b@null', '@acme/c@1.2.3', '@acme/d@2.0.0-rc.1']);
});

test('a missing package on JSR, or an ESLint rule name, is info, not "not found"', async () => {
  const fetchImpl = async (url) => {
    const ok = url.includes('/-/v1/search') || url === 'https://jsr.io/@acme/on-jsr/meta.json'
      || url.endsWith('/@acme%2feslint-plugin');
    const body = url.includes('/-/v1/search') ? { total: 5 } : { 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': {} } };
    return { ok, status: ok ? 200 : 404, json: async () => body };
  };
  const doc = { file: 'x.md', ...parseMarkdown('npx jsr add @acme/on-jsr, rule "@acme/no-shadow"') };
  const { findings } = await checkPackages([doc], { packageScopes: ['*'] }, { fetchImpl });
  assert.deepEqual(findings.map((f) => `${f.severity}:${f.rule}:${f.package}`), [
    'info:package-on-jsr:@acme/on-jsr',
    'info:eslint-rule:@acme/no-shadow',
  ]);
});

test('applyRename picks the longest matching prefix', () => {
  const renames = { '@a/': '@b/', '@a/sdk-': '@c/sdk-' };
  assert.equal(applyRename('@a/sdk-core', renames), '@c/sdk-core');
  assert.equal(applyRename('@a/other', renames), '@b/other');
  assert.equal(applyRename('@z/x', renames), null);
});

test('semver: numeric comparison, prereleases, and breaking detection', () => {
  assert.equal(compareVersions('0.9.0', '0.10.0'), -1); // string comparison would say the opposite
  assert.equal(compareVersions('2.0.0-rc.1', '2.0.0'), -1);
  assert.equal(compareVersions('1.0.0-beta.10', '1.0.0-beta.9'), 1);
  assert.ok(isBreakingBehind('0.21.0', '0.22.0')); // 0.x minor bump is breaking
  assert.ok(!isBreakingBehind('4.1.0', '4.2.0'));
  assert.ok(isBreakingBehind('4.1.1', '5.0.1'));
});
