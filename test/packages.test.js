import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDocFiles, loadDocs } from '../src/scan.js';
import { extractPackageRefs, checkPackages, applyRename } from '../src/checks/packages.js';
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
