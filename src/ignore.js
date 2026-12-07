// ignore.js — let authors hide a finding they've decided is fine.

/**
 * Authors can hide a finding they've decided is fine, right where it happens:
 *
 *   <!-- docs-drift-ignore-next-line -->      (Markdown)
 *   {/* docs-drift-ignore-next-line *\/}       (MDX: HTML comments aren't allowed there)
 *   npm install mppx@0.6.31  # docs-drift-ignore-line
 *
 * Any text containing the marker works, so it fits whatever comment syntax the line
 * allows. Keeping the decision next to the line means a reviewer sees it, and it
 * disappears if the line is deleted.
 */
export function dropIgnored(findings, docs) {
  const linesByFile = new Map(docs.map((d) => [d.file, d.lines]));
  return findings.filter((f) => {
    const lines = linesByFile.get(f.file);
    if (!lines || !f.line) return true;
    return !(lines[f.line - 1]?.includes('docs-drift-ignore-line') || lines[f.line - 2]?.includes('docs-drift-ignore-next-line'));
  });
}
