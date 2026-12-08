import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { loadDocs } from '../src/scan.js';
import { checkLinks } from '../src/checks/links.js';

// A tiny repository with a real history, replaying what happened to AnchorKit:
// a page deleted on purpose, a page moved, and a page whose links were written
// for its old folder.
const repo = await mkdtemp(path.join(os.tmpdir(), 'docs-drift-history-'));
const run = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' });
const write = async (file, text) => {
  await mkdir(path.dirname(path.join(repo, file)), { recursive: true });
  await writeFile(path.join(repo, file), text);
};
run('init', '-q');
run('config', 'user.email', 't@example.com');
run('config', 'user.name', 'Test');
await write('API_SPEC.md', '# API\n');
await write('GUIDE.md', '# Guide\n');
await write('CONTRIBUTING.md', 'See [the README](./README.md).\n');
await write('README.md', '# Project\n');
run('add', '.');
run('commit', '-q', '-m', 'add docs');
run('rm', '-q', 'API_SPEC.md');
run('commit', '-q', '-m', 'Remove docs for an API that does not exist');
run('mv', 'GUIDE.md', 'guide.md.tmp');
await mkdir(path.join(repo, 'docs'), { recursive: true });
run('mv', 'guide.md.tmp', 'docs/GUIDE.md');
run('mv', 'CONTRIBUTING.md', 'docs/CONTRIBUTING.md');
run('commit', '-q', '-m', 'move docs into docs/');
await write('index.md', '[api](./API_SPEC.md) [guide](./GUIDE.md) [typo](./GIUDE.md) [image](./logo.png) [route](./install) [folder route](./docs/)\n');

const page = (f) => path.join(repo, f);
const { findings } = await checkLinks(await loadDocs([page('index.md'), page('docs/CONTRIBUTING.md')]));
const say = (target) => findings.find((f) => f.message.includes(`"${target}"`))?.message;

test('a deleted page: says when, and the commit message that says why', () => {
  assert.match(say('./API_SPEC.md'), /deleted in \w+ \(\d{4}-\d\d-\d\d\): "Remove docs for an API that does not exist"/);
});

test('a moved page: says where it went, and gives the corrected link', () => {
  assert.match(say('./GUIDE.md'), /moved to docs\/GUIDE.md .* Link to "\.\/docs\/GUIDE\.md" instead/);
});

test('a path that never existed: says so (a typo, or a page never added)', () => {
  assert.match(say('./GIUDE.md'), /never existed/);
});

test('a link written for the page\'s old folder: explains it and gives the fix', () => {
  assert.match(say('./README.md'), /this page was moved in .* where it meant README\.md\. Link to "\.\.\/README\.md" instead/);
});

test('any file can be checked (not just .md); links with no extension, or ending in /, are routes', () => {
  assert.ok(say('./logo.png'));
  assert.equal(say('./install'), undefined);
  assert.equal(say('./docs/'), undefined);
});

test.after(() => rm(repo, { recursive: true, force: true }));
