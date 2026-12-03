# docs-drift

**Catch documentation drift before your readers do.**

Docs rot quietly. A package gets renamed, a version gets deprecated, a page moves, a compiler ships a new language version, and the docs keep telling readers to do things that no longer work. `docs-drift` scans Markdown and MDX, checks every claim it can verify against the real source of truth, and reports what has gone stale. It runs as a CLI or as a GitHub Action.

| Check | Catches | Source of truth |
|---|---|---|
| `packages` | packages that don't exist, are deprecated, or were renamed; version pins that are missing, deprecated, or behind by a breaking release | the npm registry (live) + your `renames` map |
| `links` | relative links to `.md`/`.mdx` files that don't exist | the filesystem |
| `compact` | complete [Compact](https://docs.midnight.network) contracts that no longer compile | the real Compact compiler |

It has zero dependencies. It needs Node 20 or later, and nothing else.

---

## Tutorial: your first scan (2 minutes)

```bash
git clone https://github.com/Gutopro/docs-drift-checker.git
cd your-docs-repo
node ../docs-drift-checker/src/cli.js docs
```

You'll see findings grouped by problem, each with the files and lines it affects:

```text
✖ [links/broken-relative-link] link target "../../ledger-adt.mdx" does not exist
    docs/compact/standard-library/README.md:92
    docs/compact/standard-library/exports.md:224
⚠ [packages/version-behind] @midnight-ntwrk/compact-runtime@0.21.0 is behind latest 0.22.0 (breaking release)
    docs/guides/node-server-wallet.mdx:72

Scanned 157 files. 4 errors, 72 warnings.
```

`✖` errors fail the run (exit code 1). `⚠` warnings are reported but don't fail it, unless you pass `--fail-on warning`.

## How-to guides

### Run it in GitHub Actions

```yaml
# .github/workflows/docs-drift.yml
on: [pull_request]
jobs:
  drift:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: Gutopro/docs-drift-checker@v0
```

Findings appear as annotations on the lines in the pull request diff, and as a table on the run's summary page. For a fuller setup (a fast check on every PR, plus a weekly Compact compile run) see [`examples/midnight-docs-workflow.yml`](examples/midnight-docs-workflow.yml).

### Tell it that a package moved

When a project moves to a new npm scope but keeps publishing the old one, npm can't tell you which is canonical. Write it down:

```json
{ "renames": { "@midnight-ntwrk/wallet-sdk-": "@midnightntwrk/wallet-sdk-" } }
```

### Ignore packages that are never published

Example apps often use private workspace names:

```json
{ "ignorePackages": ["@midnight-ntwrk/example-*"] }
```

### Skip a code sample that is meant to fail

Add `nocompile` (the Midnight docs' existing convention) or `docs-drift-ignore` to the fence. Docusaurus ignores unknown words there, so the page renders the same:

````md
```compact nocompile
pragma language_version 0.28;
export circuit sumTo(n: Uint<8>): Uint<8> { return sumTo(n); } // rejected: recursion involving sumTo
```
````

Change the list with `ignoreMarkers` in the config.

### Check Compact samples against a specific compiler

```json
{ "checks": ["compact"], "compactCommand": "compact compile +0.36.0" }
```

`+VERSION` selects an installed toolchain for that run only. Your default stays the same.

## Reference

### CLI

```text
docs-drift [paths...] [options]

  -c, --check <list>     packages, links, compact (comma-separated)
      --config <file>    config file (default: .docs-drift.json)
      --format <fmt>     text | json | github   (github is the default inside Actions)
      --fail-on <level>  error | warning | info | none   (default: error)
  -v, --verbose          show info findings and every location
```

Exit codes: `0` no failing findings · `1` drift found · `2` the tool itself failed (bad config, unknown check).

### Config file (`.docs-drift.json`)

| Key | Default | Meaning |
|---|---|---|
| `include` | `["."]` | folders/files to scan (CLI paths override this) |
| `exclude` | `node_modules`, `.git`, `build`, `.docusaurus` | names (`_*`) or path suffixes (`docs/relnotes`) to skip |
| `packageScopes` | `@midnight-ntwrk`, `@midnightntwrk` | npm scopes to check |
| `renames` | `{}` | `{ "old prefix": "new prefix" }` |
| `ignorePackages` | `[]` | names or `*` patterns to skip |
| `checks` | `["packages", "links"]` | `compact` is opt-in (needs the compiler) |
| `compactCommand` | `compact compile` | command used to compile samples |
| `ignoreMarkers` | `docs-drift-ignore`, `nocompile` | fence words that skip a Compact sample |
| `failOn` | `error` | minimum severity that fails the run |

### Findings

| Rule | Severity | Meaning |
|---|---|---|
| `package-not-found` | error | no such package on npm |
| `version-not-found` | error | pinned version was never published (or was unpublished) |
| `package-deprecated` | warning | the package's latest release is deprecated (message included) |
| `package-renamed` | warning | matches a `renames` rule |
| `version-deprecated` | warning | the pinned version is deprecated |
| `version-behind` | warning / info | pin is behind latest: warning if by a breaking release, otherwise info |
| `broken-relative-link` | error | relative `.md`/`.mdx` link target doesn't exist |
| `compile-failed` | error | complete Compact sample doesn't compile; compiler message included |
| `compile-skipped` | info | sample imports files that aren't in the docs |

## Explanation: design choices

- **Only report what can be verified.** Every finding comes from an authority (npm, the filesystem, the compiler). The tool never guesses. A docs linter that raises false alarms gets switched off within a week.
- **Route links are out of scope.** `/docs/foo` style links depend on the site generator's routing, and `docusaurus build` already checks them. File links can be checked exactly, so we check those.
- **Only complete Compact contracts are compiled.** A sample is treated as complete when it declares `pragma language_version`. Fragments can't compile alone, and reporting them would bury real problems.
- **Historical docs are excluded by config, not by code.** Release notes are *supposed* to mention old versions. Which folders are historical is a project decision, so it lives in `.docs-drift.json`.
- **Scheduled runs matter as much as PR runs.** Most drift isn't caused by editing docs. It's caused by the world changing around them (a new release, a deprecation). A weekly run catches that.

See [LEARN.md](LEARN.md) for a guided walkthrough of the source code.

## License

MIT
