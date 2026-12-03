// compact.js — compile the Compact contracts that appear in the docs.
//
// Most ```compact blocks are fragments: a single circuit, or a line of syntax.
// Fragments can't compile on their own, and failing on them would bury real
// problems in noise. So we only compile *complete* contracts, meaning blocks that
// declare `pragma language_version`, because that is how a full source file starts.
//
// We don't decide whether the code is correct. We ask the real compiler and report
// what it says. `--skip-zk` skips proving-key generation, which is slow and not
// needed to know whether the code type-checks.

import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

// Authors can opt a block out by adding a marker word to its fence:  ```compact nocompile
// Use it for samples that are *meant* to fail, like "here is what the compiler rejects".
// "nocompile" is the convention the Midnight docs already use, so it's on by default.
// Adopt a project's existing conventions instead of making authors learn new ones.
export const DEFAULT_IGNORE_MARKERS = ['docs-drift-ignore', 'nocompile'];

export function extractContracts(docs, markers = DEFAULT_IGNORE_MARKERS, langs = ['compact']) {
  const contracts = [];
  for (const doc of docs) {
    for (const block of doc.codeBlocks) {
      const words = block.meta?.split(/\s+/) ?? [];
      if (words.some((w) => markers.includes(w))) continue;
      if (langs.includes(block.lang) && /\bpragma\s+language_version\b/.test(block.content)) {
        const pragma = block.content.match(/pragma\s+language_version\s+([^;]+);/)?.[1].trim() ?? null;
        contracts.push({ file: doc.file, line: block.startLine, source: block.content, pragma });
      }
    }
  }
  return contracts;
}

/**
 * Pull the useful part out of compiler output. The compiler reports like this:
 *
 *   Exception: 17.compact line 1 char 1:
 *     language version 0.23.0 mismatch
 *
 * The first line is *where*, the indented line is *why*. A reviewer needs both,
 * and doesn't need our temporary file name, so we turn it into
 * "line 1 char 1: language version 0.23.0 mismatch".
 * Exported so it can be unit-tested without running a compiler.
 */
export function summarizeCompilerError(output) {
  const lines = output.split('\n').map((l) => l.trim()).filter(Boolean);
  const at = lines.findIndex((l) => /error|exception|failed/i.test(l));
  if (at === -1) return lines[0] ?? 'compilation failed';
  const where = lines[at].replace(/^Exception:\s*\S+\.compact\s*/, '').replace(/:$/, '');
  const why = lines[at + 1];
  return why ? `${where}: ${why}` : where;
}

export async function checkCompact(docs, config) {
  // "compact compile" -> program "compact", base args ["compile"]
  const [program, ...baseArgs] = (config.compactCommand ?? 'compact compile').split(/\s+/);

  // Is the compiler installed? If not, say so instead of failing every sample.
  let compilerVersion;
  try {
    compilerVersion = (await run(program, [...baseArgs, '--version'])).stdout.trim();
  } catch {
    return { findings: [], notes: [`skipped: "${program}" not found on PATH; install the Compact toolchain to enable this check`], stats: {} };
  }

  const contracts = extractContracts(docs, config.ignoreMarkers ?? DEFAULT_IGNORE_MARKERS);
  const findings = [];
  const work = await mkdtemp(path.join(tmpdir(), 'docs-drift-'));

  try {
    for (const [i, c] of contracts.entries()) {
      const dir = path.join(work, String(i));
      const src = path.join(work, `${i}.compact`);
      await writeFile(src, c.source);
      try {
        await run(program, [...baseArgs, '--skip-zk', src, dir], { timeout: 120_000 });
      } catch (err) {
        const output = `${err.stderr ?? ''}\n${err.stdout ?? ''}`;
        const reason = summarizeCompilerError(output);
        // A sample that imports another file can't compile on its own. That's a
        // limit of checking one block at a time, not a bug in the docs, so we
        // report it as info instead of crying wolf.
        const missingImport = /failed to locate file/i.test(reason);
        findings.push({
          check: 'compact',
          rule: missingImport ? 'compile-skipped' : 'compile-failed',
          severity: missingImport ? 'info' : 'error',
          file: c.file,
          line: c.line,
          message: missingImport
            ? `Compact sample imports a file that isn't in the docs, so it can't be compiled alone (${reason})`
            : `Compact sample (pragma ${c.pragma ?? '?'}) does not compile with compiler ${compilerVersion}: ${reason}`,
        });
      }
    }
  } finally {
    await rm(work, { recursive: true, force: true }); // always clean up temp files
  }

  return { findings, notes: [], stats: { contracts: contracts.length, compiler: compilerVersion } };
}
