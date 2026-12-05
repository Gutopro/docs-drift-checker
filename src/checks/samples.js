// samples.js — run code samples from the docs through a real checker for their language.
//
// The idea is the same as the Compact check, made general: don't decide whether a
// sample is correct, ask the tool that knows. Each entry in the config's "samples"
// list says which code blocks to pick and which command checks them:
//
//   { "lang": ["js", "javascript"], "command": "node --check {file}", "ext": ".mjs" }
//   { "lang": "python", "command": "python3 -m py_compile {file}", "ext": ".py" }
//   { "lang": ["bash", "sh"], "command": "bash -n {file}", "ext": ".sh" }
//
//   lang      fence language(s) to pick: ```python
//   command   the checker. {file} becomes the sample's temp file, {dir} an empty
//             output folder. With no {file}, the file is added at the end.
//   ext       file extension for the temp file (some tools care), default ".txt"
//   requires  optional regular expression: only blocks that match are checked.
//             Use it to skip fragments, like Compact's "pragma language_version".
//   name      optional label for reports, default: the first lang
//
// The command runs without a shell (execFile), so a sample's contents or file name
// can never be read as extra shell commands.

import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

// Authors can opt a block out by adding a marker word to its fence:  ```python nocompile
// Use it for samples that are *meant* to fail, like "here is what the checker rejects".
// "nocompile" is the convention the Midnight docs already use, so it's on by default.
export const DEFAULT_IGNORE_MARKERS = ['docs-drift-ignore', 'nocompile'];

/** Pick the code blocks a sample rule applies to. */
export function extractSamples(docs, { lang, requires }, markers = DEFAULT_IGNORE_MARKERS) {
  const langs = [lang].flat().map((l) => l.toLowerCase());
  const mustMatch = requires ? new RegExp(requires) : null;
  const samples = [];
  for (const doc of docs) {
    for (const block of doc.codeBlocks) {
      const words = block.meta?.split(/\s+/) ?? [];
      if (words.some((w) => markers.includes(w))) continue;
      if (!langs.includes(block.lang)) continue;
      if (mustMatch && !mustMatch.test(block.content)) continue;
      samples.push({ file: doc.file, line: block.startLine, source: block.content });
    }
  }
  return samples;
}

/**
 * Pull the useful part out of checker output: the first line that mentions an
 * error, plus the line after it (compilers usually say *where*, then *why*).
 *
 *   Exception: 17.compact line 1 char 1:          ->  line 1 char 1: language
 *     language version 0.23.0 mismatch                version 0.23.0 mismatch
 *
 * Exported so it can be unit-tested without running a compiler.
 */
export function summarizeCompilerError(output) {
  const lines = output.split('\n').map((l) => l.trim()).filter(Boolean);
  const at = lines.findIndex((l) => /error|exception|failed/i.test(l));
  if (at === -1) return lines[0] ?? 'check failed';
  // Drop the temp file's name ("Exception: 17.compact line 1" -> "line 1").
  const where = lines[at].replace(/^Exception:\s*\S+\s+(?=line\b)/, '').replace(/:$/, '');
  const why = lines[at + 1];
  // "SyntaxError: x" already says why; only add the next line when "where" ends in a location.
  return why && !/error:/i.test(where) ? `${where}: ${why}` : where;
}

/**
 * Run `command` on each sample, in a temporary folder that is always cleaned up.
 * Returns { missing: true } if the command's program isn't installed, otherwise
 * { failures: [{ sample, reason }] }.
 */
export async function runSamples(samples, command, { ext = '.txt', timeout = 120_000 } = {}) {
  const [program, ...template] = command.trim().split(/\s+/);
  if (!template.some((a) => a.includes('{file}'))) template.push('{file}');

  const failures = [];
  const work = await mkdtemp(path.join(tmpdir(), 'docs-drift-'));
  try {
    for (const [i, sample] of samples.entries()) {
      const file = path.join(work, `${i}${ext}`);
      const dir = path.join(work, `${i}-out`);
      await writeFile(file, sample.source);
      await mkdir(dir);
      const args = template.map((a) => a.replaceAll('{file}', file).replaceAll('{dir}', dir));
      try {
        await run(program, args, { timeout });
      } catch (err) {
        // ENOENT here means the program itself wasn't found, not that the sample failed.
        if (err.code === 'ENOENT') return { missing: true, failures: [] };
        // Hide our temp folder from the message: readers need the docs location, not /tmp/...
        const output = `${err.stderr ?? ''}\n${err.stdout ?? ''}`.replaceAll(file, 'sample').replaceAll(work, '');
        failures.push({ sample, reason: summarizeCompilerError(output) });
      }
    }
  } finally {
    await rm(work, { recursive: true, force: true }); // always clean up temp files
  }
  return { missing: false, failures };
}

/** The "samples" check: every rule in config.samples. */
export async function checkSamples(docs, config) {
  const findings = [];
  const notes = [];
  const stats = {};
  for (const rule of config.samples ?? []) {
    if (!rule.lang || !rule.command) throw new Error('each "samples" entry needs "lang" and "command"');
    const name = rule.name ?? [rule.lang].flat()[0];
    const samples = extractSamples(docs, rule, config.ignoreMarkers ?? DEFAULT_IGNORE_MARKERS);
    stats[name] = samples.length;
    if (!samples.length) continue;

    const result = await runSamples(samples, rule.command, rule);
    if (result.missing) {
      notes.push(`skipped ${name}: "${rule.command.split(/\s+/)[0]}" not found on PATH`);
      continue;
    }
    for (const { sample, reason } of result.failures) {
      findings.push({
        check: 'samples',
        rule: 'sample-failed',
        severity: 'error',
        file: sample.file,
        line: sample.line,
        message: `${name} sample fails "${rule.command}": ${reason}`,
      });
    }
  }
  if (!(config.samples ?? []).length) notes.push('no "samples" rules in the config, so nothing to check');
  return { findings, notes, stats };
}
