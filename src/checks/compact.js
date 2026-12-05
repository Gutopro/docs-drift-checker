// compact.js — compile the Compact contracts that appear in the docs.
//
// This is the "samples" check (samples.js) with Midnight-specific settings built in.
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
import { promisify } from 'node:util';
import { DEFAULT_IGNORE_MARKERS, extractSamples, runSamples, summarizeCompilerError } from './samples.js';

export { DEFAULT_IGNORE_MARKERS, summarizeCompilerError };

const run = promisify(execFile);
const COMPLETE_CONTRACT = '\\bpragma\\s+language_version\\b';

export function extractContracts(docs, markers = DEFAULT_IGNORE_MARKERS) {
  return extractSamples(docs, { lang: 'compact', requires: COMPLETE_CONTRACT }, markers).map((s) => ({
    ...s,
    pragma: s.source.match(/pragma\s+language_version\s+([^;\n]+);/)?.[1].trim() ?? null,
  }));
}

export async function checkCompact(docs, config) {
  // "compact compile" -> program "compact", base args ["compile"]
  const command = config.compactCommand ?? 'compact compile';
  const [program, ...baseArgs] = command.split(/\s+/);

  // Is the compiler installed? If not, say so instead of failing every sample.
  let compilerVersion;
  try {
    compilerVersion = (await run(program, [...baseArgs, '--version'])).stdout.trim();
  } catch {
    return { findings: [], notes: [`skipped: "${program}" not found on PATH; install the Compact toolchain to enable this check`], stats: {} };
  }

  const contracts = extractContracts(docs, config.ignoreMarkers ?? DEFAULT_IGNORE_MARKERS);
  const { failures } = await runSamples(contracts, `${command} --skip-zk {file} {dir}`, { ext: '.compact' });

  const findings = failures.map(({ sample: c, reason }) => {
    // A sample that imports another file can't compile on its own. That's a
    // limit of checking one block at a time, not a bug in the docs, so we
    // report it as info instead of crying wolf.
    const missingImport = /failed to locate file/i.test(reason);
    return {
      check: 'compact',
      rule: missingImport ? 'compile-skipped' : 'compile-failed',
      severity: missingImport ? 'info' : 'error',
      file: c.file,
      line: c.line,
      message: missingImport
        ? `Compact sample imports a file that isn't in the docs, so it can't be compiled alone (${reason})`
        : `Compact sample (pragma ${c.pragma ?? '?'}) does not compile with compiler ${compilerVersion}: ${reason}`,
    };
  });

  return { findings, notes: [], stats: { contracts: contracts.length, compiler: compilerVersion } };
}
