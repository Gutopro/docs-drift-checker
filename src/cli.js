#!/usr/bin/env node
// cli.js — the entry point. Reads arguments, runs the checks, prints the report,
// and sets the exit code. The exit code is the most important output in CI:
// 0 means the step passes, anything else fails it.

import { parseArgs } from 'node:util';
import { loadConfig } from './config.js';
import { findDocFiles, loadDocs } from './scan.js';
import { checkPackages } from './checks/packages.js';
import { checkLinks } from './checks/links.js';
import { checkCompact } from './checks/compact.js';
import { checkSamples } from './checks/samples.js';
import { checkRuntimes } from './checks/runtimes.js';
import { dropIgnored } from './ignore.js';
import { readFileSync } from 'node:fs';
import { SEVERITY_RANK, formatText, formatAnnotations, formatSummary, writeStepSummary } from './report.js';

// A registry of checks: adding a new check means writing one function with the
// signature (docs, config) => { findings, notes, stats } and adding it here.
const CHECKS = { packages: checkPackages, links: checkLinks, samples: checkSamples, compact: checkCompact, runtimes: checkRuntimes };

const HELP = `Usage: docs-drift [paths...] [options]

Scan Markdown/MDX docs for drift. Paths default to "include" in the config, or ".".

Options:
  -c, --check <list>     Checks to run, comma-separated: ${Object.keys(CHECKS).join(', ')}
      --config <file>    Config file (default: .docs-drift.json)
      --format <fmt>     text (default), json, or github (annotations + job summary)
      --fail-on <level>  error (default), warning, info, or none
  -v, --verbose          Show info-level findings and every location
      --version          Print the docs-drift version
  -h, --help             Show this help

Docs: https://github.com/Gutopro/docs-drift-checker#readme
`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      check: { type: 'string', short: 'c' },
      config: { type: 'string', default: '.docs-drift.json' },
      format: { type: 'string' },
      'fail-on': { type: 'string' },
      verbose: { type: 'boolean', short: 'v', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', default: false },
    },
  });
  if (values.help) return void console.log(HELP);
  if (values.version) {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    return void console.log(pkg.version);
  }

  const config = await loadConfig(values.config, {
    include: positionals.length ? positionals : undefined,
    checks: values.check?.split(',').map((s) => s.trim()),
    failOn: values['fail-on'],
  });
  // Inside GitHub Actions the default format is "github"; anywhere else it's text.
  const format = values.format ?? (process.env.GITHUB_ACTIONS === 'true' ? 'github' : 'text');

  for (const name of config.checks) {
    if (!CHECKS[name]) throw new Error(`unknown check "${name}". Available: ${Object.keys(CHECKS).join(', ')}`);
  }

  const files = await findDocFiles(config.include, config.exclude);
  const docs = await loadDocs(files);

  const findings = [];
  const stats = { files: { scanned: files.length } };
  for (const name of config.checks) {
    const result = await CHECKS[name](docs, config);
    findings.push(...result.findings);
    stats[name] = result.stats;
    for (const note of result.notes) console.error(`[${name}] ${note}`);
  }
  const kept = dropIgnored(findings, docs);
  const ignored = findings.length - kept.length;
  findings.length = 0;
  findings.push(...kept);
  if (ignored) console.error(`docs-drift: ${ignored} finding(s) hidden by docs-drift-ignore comments`);

  if (format === 'json') {
    console.log(JSON.stringify({ stats, findings }, null, 2));
  } else {
    console.log(formatText(findings, { verbose: values.verbose }));
    if (format === 'github') {
      const annotations = formatAnnotations(findings);
      if (annotations) console.log(annotations);
      await writeStepSummary(formatSummary(findings, stats));
    }
    console.error(`\nScanned ${files.length} files. ${findings.filter((f) => f.severity === 'error').length} errors, ${findings.filter((f) => f.severity === 'warning').length} warnings.`);
  }

  if (config.failOn !== 'none') {
    const threshold = SEVERITY_RANK[config.failOn];
    if (threshold === undefined) throw new Error(`--fail-on must be error, warning, info, or none`);
    if (findings.some((f) => SEVERITY_RANK[f.severity] >= threshold)) process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`docs-drift: ${err.message}`);
  process.exitCode = 2; // 2 = the tool itself broke, as opposed to 1 = drift found
});
