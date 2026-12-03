// report.js — present findings to humans (terminal), to GitHub (annotations and a
// job summary), or to other programs (JSON).
//
// Keeping presentation separate from detection means a check never has to care
// where its output ends up, and adding a new output format touches only this file.

import { appendFile } from 'node:fs/promises';
import path from 'node:path';

export const SEVERITY_RANK = { info: 0, warning: 1, error: 2 };
const ICON = { error: '✖', warning: '⚠', info: 'ℹ' };

const rel = (f) => path.relative(process.cwd(), f) || f;

/** Group findings by rule + package/message so 600 identical hits read as one line. */
function group(findings) {
  const groups = new Map();
  for (const f of findings) {
    const key = `${f.severity}|${f.rule}|${f.package ?? f.message}`;
    if (!groups.has(key)) groups.set(key, { ...f, locations: [] });
    groups.get(key).locations.push(`${rel(f.file)}:${f.line}`);
  }
  return [...groups.values()].sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
}

export function formatText(findings, { verbose = false } = {}) {
  const shown = verbose ? findings : findings.filter((f) => f.severity !== 'info');
  if (shown.length === 0) return 'No drift found.';
  const out = [];
  for (const g of group(shown)) {
    out.push(`${ICON[g.severity]} [${g.check}/${g.rule}] ${g.message}`);
    const max = verbose ? Infinity : 5;
    for (const loc of g.locations.slice(0, max)) out.push(`    ${loc}`);
    if (g.locations.length > max) out.push(`    … and ${g.locations.length - max} more`);
  }
  return out.join('\n');
}

/**
 * GitHub Actions "workflow commands": a line printed as
 *   ::warning file=docs/x.mdx,line=12::message
 * becomes an inline annotation on that line in the pull request diff.
 * Docs: https://docs.github.com/actions/reference/workflow-commands-for-github-actions
 */
export function formatAnnotations(findings) {
  // Messages must escape %, \r and \n, or GitHub will cut them short.
  const esc = (s) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  return findings
    .filter((f) => f.severity !== 'info')
    .map((f) => `::${f.severity === 'error' ? 'error' : 'warning'} file=${rel(f.file)},line=${f.line},title=docs-drift ${f.rule}::${esc(f.message)}`)
    .join('\n');
}

/** A Markdown table for the job summary page ($GITHUB_STEP_SUMMARY). */
export function formatSummary(findings, stats) {
  const rows = group(findings.filter((f) => f.severity !== 'info'));
  const count = (s) => findings.filter((f) => f.severity === s).length;
  const lines = [
    '## docs-drift report',
    '',
    `**${count('error')}** errors · **${count('warning')}** warnings · ${count('info')} info`,
    '',
    Object.entries(stats).map(([check, s]) => `- \`${check}\`: ${Object.entries(s).map(([k, v]) => `${v} ${k}`).join(', ')}`).join('\n'),
    '',
  ];
  if (rows.length) {
    lines.push('| Severity | Check | Finding | Occurrences | First location |', '|---|---|---|---|---|');
    for (const g of rows) {
      const msg = g.message.replace(/\|/g, '\\|');
      lines.push(`| ${g.severity} | ${g.check} | ${msg} | ${g.locations.length} | \`${g.locations[0]}\` |`);
    }
  }
  return lines.join('\n') + '\n';
}

export async function writeStepSummary(markdown) {
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, markdown);
}
