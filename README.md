# docs-drift

**Catch documentation drift before your readers do.**

Docs rot quietly. A package gets renamed or deprecated, a page moves, a compiler ships a new version, and the docs keep telling readers to do things that no longer work. `docs-drift` scans Markdown and MDX, checks every claim it can verify against the real source of truth, and reports what has gone stale. It works on any docs folder, as a CLI or as a GitHub Action.

| Check | Catches | Source of truth |
|---|---|---|
| `packages` | npm packages that don't exist or are deprecated; version pins that were never published, are deprecated, or are behind by a breaking release | the npm registry (live) |
| `links` | relative links to files that don't exist, explaining from git history whether each target was moved (with the fixed link), deleted (and why), or never existed | the filesystem and git |
| `samples` | code samples that no longer parse or compile, in any language with a command-line checker | the real checker (`node --check`, `python3 -m py_compile`, …) |
| `compact` | complete [Compact](https://docs.midnight.network) contracts that no longer compile (for Midnight docs) | the real Compact compiler |

It has zero dependencies. It needs Node 20 or later, and nothing else.

**New to this?** Read the [beginner's manual (PDF)](manual/docs-drift-manual.pdf): what to type, what you'll see, and what it means, step by step.

## Tested on real docs

Every finding below was checked by hand, then reported to the project's maintainers.

| Project | Found | Reported |
|---|---|---|
| [Midnight docs](https://github.com/midnightntwrk/midnight-docs) | links broken when pages are copied in from the Compact repo; the site's own link check only re-checks changed files | [midnight-docs#1753](https://github.com/midnightntwrk/midnight-docs/pull/1753) |
| [Stellar docs](https://github.com/stellar/stellar-docs) | the wallet guide teaches `@stellar/typescript-wallet-sdk`, deprecated on npm three days before the scan | [stellar-docs#3272](https://github.com/stellar/stellar-docs/issues/3272) |
| [MetaMask docs](https://github.com/MetaMask/metamask-docs) | the React Native guide's default installs `react-native-quick-crypto` 0.7.x, deprecated two days before the scan over a high-severity security advisory | [metamask-docs#3091](https://github.com/MetaMask/metamask-docs/issues/3091) |
| MetaMask docs | the Sui and Dynamic guides install deprecated packages | [metamask-docs#3092](https://github.com/MetaMask/metamask-docs/issues/3092) |

**docs-drift learns from every case.** Each finding is checked by hand, and whatever had to be investigated manually becomes something the tool does itself. The [casebook](CASES.md) records each case, what the tool got wrong, and what it learned.

The trial also improved the tool. The first scans of Stellar and MetaMask raised 102 errors, all false positives: version ranges read as exact versions, packages published on JSR, ESLint rule names, and pages generated at build time. Version 0.2.1 checks each of those with the authority that knows (jsr.io, npm, git), and both sites now scan with 0 false errors. [NEAR's docs](https://github.com/near/docs) scanned clean.

---

## Tutorial: your first scan (1 minute)

From the root of any repository with Markdown docs:

```bash
npx github:Gutopro/docs-drift-checker docs
```

No config is needed. With no settings it runs `packages` and `links`: it checks every `@scope/name` package in your docs, every package named in an install command (`npm install express`), and every relative link to a `.md`/`.mdx` file.

You'll see findings grouped by problem, each with the files and lines it affects:

```text
✖ [packages/package-not-found] @acme/widgets does not exist on npm (renamed, misspelled, or unpublished?)
    docs/install.md:12
✖ [links/broken-relative-link] link target "./setup.md" does not exist
    docs/guides/quickstart.md:40
⚠ [packages/version-behind] express@4.0.0 is behind latest 5.3.0 (breaking release)
    docs/guides/server.md:8
⚠ [packages/package-deprecated] left-pad is deprecated: "use String.prototype.padStart()"
    docs/guides/server.md:9

Scanned 42 files. 2 errors, 2 warnings.
```

`✖` errors fail the run (exit code 1). `⚠` warnings are reported but don't fail it, unless you pass `--fail-on warning`.

## How-to guides

### Run it on every pull request

```yaml
# .github/workflows/docs-drift.yml
name: Docs drift
on:
  pull_request:
  schedule:
    - cron: '0 6 * * 1' # weekly: catches drift caused by new releases, not just new edits
permissions:
  contents: read
jobs:
  drift:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: Gutopro/docs-drift-checker@v0
```

Findings appear as annotations on the lines in the pull request diff, and as a table on the run's summary page.

The scheduled run matters as much as the PR run. Most drift isn't caused by editing docs: it's caused by the world changing around them, like a new major release or a deprecation.

### Set it up for your project

Put a `.docs-drift.json` at the repository root. A good starting point ([`examples/any-project.docs-drift.json`](examples/any-project.docs-drift.json)):

```json
{
  "include": ["docs", "README.md"],
  "exclude": ["node_modules", ".git", "build", "CHANGELOG.md"],
  "checks": ["packages", "links", "samples"],
  "samples": [
    { "lang": ["js", "javascript"], "command": "node --check {file}", "ext": ".mjs" },
    { "lang": ["python", "py"], "command": "python3 -m py_compile {file}", "ext": ".py" },
    { "lang": ["bash", "sh"], "command": "bash -n {file}", "ext": ".sh" }
  ]
}
```

Exclude changelogs and release notes: they're *supposed* to mention old versions.

### Check only your own packages

By default every `@scope/name` is checked. When one isn't found, docs-drift asks npm whether its scope has any packages at all. If it has none (like Docusaurus's `@site/src/...` alias), it's reported as info, not an error.

To check only your project's packages, and treat every missing one as an error:

```json
{ "packageScopes": ["@acme"] }
```

To stop checking unscoped names in install commands, set `"installCommands": false`.

### Check code samples in any language

Each entry in `samples` says which fenced code blocks to pick and which command checks them:

| Key | Meaning |
|---|---|
| `lang` | fence language, or a list of them: `"python"` matches ` ```python ` |
| `command` | the checker. `{file}` becomes the sample's temp file, `{dir}` an empty output folder. With no `{file}`, the file is added at the end. |
| `ext` | extension for the temp file (default `.txt`). Some tools care: `.mjs` lets `node --check` accept `import`. |
| `requires` | optional regular expression: only blocks that match are checked. Use it to skip fragments. |
| `name` | optional label for reports (default: the first `lang`) |

Choose a checker that validates syntax without needing your project installed. `node --check`, `python3 -m py_compile` and `bash -n` all work on GitHub's `ubuntu-latest` runner with no setup. If a checker isn't installed, that language is skipped with a note instead of failing.

The command runs directly, not through a shell, so the contents of a sample can never become a shell command. The config file is still trusted: it decides which programs run, so review changes to it like any other build script.

### Skip a code sample that is meant to fail

Add `nocompile` or `docs-drift-ignore` to the fence. Docusaurus and GitHub ignore unknown words there, so the page renders the same:

````md
```python nocompile
def broken(:   # this is the mistake the page is explaining
```
````

Change the list with `ignoreMarkers` in the config.

### Mark a finding as intentional

Sometimes old is on purpose: a version pinned for compatibility, say. Put a comment on the line before:

```md
<!-- docs-drift-ignore-next-line -->
npm install mppx@0.6.31
```

In MDX, where HTML comments aren't allowed, use `{/* docs-drift-ignore-next-line */}`. Inside a code block, put `docs-drift-ignore-line` in a comment on the same line: `npm install mppx@0.6.31  # docs-drift-ignore-line`. The run prints how many findings were hidden this way.

You don't need this for most mentions of old packages: see "Old packages: warning or info?" below.

### Tell it that a package moved

When a project moves to a new npm name but keeps publishing the old one, npm can't tell you which is canonical. Write it down:

```json
{ "renames": { "@old-scope/sdk-": "@new-scope/sdk-" } }
```

### Ignore packages that are never published

Example apps often use private workspace names:

```json
{ "ignorePackages": ["@acme/example-*"] }
```

### Midnight docs: check Compact contracts

The `compact` check compiles every ` ```compact ` block that is a complete contract (it declares `pragma language_version`). In GitHub Actions, the Action can install the compiler for you:

```yaml
- uses: Gutopro/docs-drift-checker@v0
  with:
    checks: compact
    compact-version: '0.36.0' # the toolchain the docs target
```

Locally, use `"compactCommand": "compact compile +0.36.0"` to pick an installed toolchain for one run. See [`examples/midnight-docs-workflow.yml`](examples/midnight-docs-workflow.yml) and [`examples/midnight-docs.docs-drift.json`](examples/midnight-docs.docs-drift.json) for a full setup.

### Install it instead of using npx

```bash
npm install --save-dev github:Gutopro/docs-drift-checker
npx docs-drift docs
```

Or add `"docs:drift": "docs-drift docs"` to your `package.json` scripts.

## Reference

### CLI

```text
docs-drift [paths...] [options]

  -c, --check <list>     packages, links, runtimes, samples, compact (comma-separated)
      --config <file>    config file (default: .docs-drift.json)
      --format <fmt>     text | json | github   (github is the default inside Actions)
      --fail-on <level>  error | warning | info | none   (default: error)
  -v, --verbose          show info findings and every location
      --version          print the version
```

Exit codes: `0` no failing findings · `1` drift found · `2` the tool itself failed (bad config, unknown check).

### Action inputs

| Input | Default | Meaning |
|---|---|---|
| `paths` | config `include` | space-separated folders or files to scan |
| `config` | `.docs-drift.json` | config file path |
| `checks` | config `checks` | comma-separated checks to run |
| `fail-on` | config `failOn` | severity that fails the step |
| `compact-version` | (none) | install this Compact compiler for the `compact` check |

### Config file (`.docs-drift.json`)

Every key is optional. Command-line flags override the file.

| Key | Default | Meaning |
|---|---|---|
| `include` | `["."]` | folders/files to scan (CLI paths override this) |
| `exclude` | `node_modules`, `.git`, `build`, `.docusaurus` | names (`_*`) or path suffixes (`docs/relnotes`) to skip |
| `checks` | `["packages", "links", "runtimes"]` | `samples` and `compact` are opt-in |
| `packageScopes` | `["*"]` | npm scopes to check; `"*"` means every scope |
| `installCommands` | `true` | also check unscoped names in `npm install`, `pnpm add`, `yarn add`, `bun add` |
| `renames` | `{}` | `{ "old prefix": "new prefix" }` |
| `ignorePackages` | `[]` | names or `*` patterns to skip |
| `samples` | `[]` | rules for the `samples` check (see above) |
| `compactCommand` | `compact compile` | command used by the `compact` check |
| `ignoreMarkers` | `docs-drift-ignore`, `nocompile` | fence words that skip a sample |
| `failOn` | `error` | minimum severity that fails the run |

### Findings

| Rule | Severity | Meaning |
|---|---|---|
| `package-not-found` | error | no such package on npm |
| `package-on-jsr` | info | not on npm, but published on [JSR](https://jsr.io): check the docs install it from there |
| `eslint-rule` | info | not a package: `@scope/eslint-plugin` exists, so it's an ESLint rule name like `@typescript-eslint/no-shadow` |
| `scope-not-on-npm` | info | the package's scope has no packages on npm at all, so it's probably a path alias (`@site/src/...`) or a private package. Only for scopes matched by `"*"`; in a scope you list, it's `package-not-found`. |
| `version-not-found` | error | pinned version was never published (or was unpublished) |
| `package-deprecated` | warning / info | the package's latest release is deprecated (message included) |
| `package-renamed` | warning | matches a `renames` rule |
| `version-deprecated` | warning / info | the pinned version is deprecated |
| `version-behind` | warning / info | pin is behind latest by a breaking release; info if not breaking |

#### Old packages: warning or info?

A deprecated or outdated package is a problem when the docs tell readers to **install or import** it. It isn't when the docs are **talking about** it. So `package-deprecated`, `version-deprecated` and `version-behind` are warnings only in code blocks and install commands, and become info, with the reason in the message, when:

- the page is about migrating or upgrading (its path contains `migrat`, `upgrad`, `changelog` or `release-notes`);
- the line already discusses the change (it says "deprecated", "legacy", "migrate", "replace", "renamed", "superseded", "no longer", or removes the package with `npm uninstall`);
- the package is only named in a sentence, not installed or imported.

Run with `-v` to see them.
| `broken-relative-link` | error | a relative link's target file doesn't exist. In a git repository, the message says what happened: moved (with the corrected link), deleted (with the commit's message), or never existed. If the linking page itself moved, it says what the link meant from the old folder. |
| `link-to-ignored-file` | info | the target doesn't exist, but git ignores it, so it's probably generated when the site builds |
| `runtime-below-tested` | warning | the docs promise an older Node.js ("Node.js 20+") than the project's CI tests or `package.json` `engines` allows. On a docs site (Docusaurus, Mintlify, MkDocs…) only the repo's own README/CONTRIBUTING/AGENTS files are compared, because CI there builds the website, not the product the pages describe. |
| `runtime-inconsistent` | warning | two docs disagree about the minimum Node.js version |
| `sample-failed` | error | a code sample fails its checker; the checker's message is included |
| `compile-failed` | error | a complete Compact sample doesn't compile |
| `compile-skipped` | info | a Compact sample imports files that aren't in the docs |

### Limits

- **npm only.** PyPI, crates.io, Go modules and others aren't checked yet.
- **Unscoped packages only in install commands.** A bare word like `react` in a sentence isn't checked, because ordinary words look the same. `npx` isn't treated as an install command, because it takes a command name, which isn't always the package name (`npx tsc` runs `typescript`).
- **Relative file links only.** Web URLs, `/site/routes`, links without a file extension or ending in `/` (routes on docs sites), and `#anchors` aren't checked. Your site generator's build (for example `docusaurus build`) already checks routes.
- **One sample at a time.** A sample that depends on code from another block, or on your project's packages, can't be checked alone: use `requires` or `nocompile` to skip those.

## Explanation: design choices

- **Only report what can be verified.** Every finding comes from an authority (npm, the filesystem, a real checker). The tool never guesses. A docs linter that raises false alarms gets switched off within a week.
- **A missing package in an unknown scope is asked about, not assumed.** Path aliases like `@site/src` look exactly like packages. Rather than keep a list of aliases, docs-drift asks npm whether the scope exists at all.
- **Before calling a package missing, ask who else could explain it.** npm's search (is the scope real?), JSR (is it published there?), and npm again (is `@scope/eslint-plugin` real, making this a rule name?). For links, git (is the missing file ignored because the build generates it?).
- **Old packages warn where readers copy them.** Telling readers to install a deprecated package is a problem; explaining that it's deprecated is good documentation. On real docs this cut warnings from 55 to 19 while keeping every real problem.
- **Only a full `x.y.z` is a pin.** `@11` and `@0.7.x` are ranges, so they can't be "not found".
- **Unscoped names need context.** `@scope/name` can't be mistaken for anything else, so it's found anywhere. `react` could be a word, so it's trusted only inside install commands.
- **Route links are out of scope.** `/docs/foo` style links depend on the site generator's routing, which already checks them. File links can be checked exactly, so we check those.
- **Samples are checked by their own tools.** docs-drift doesn't know Python or Compact. It asks `python3` or `compact`, and reports what they say.
- **A version claim is compared with what actually runs it.** "Node.js 20+" in a README is a promise; the CI matrix and `engines` are what the project really tests. `.nvmrc` is ignored, because it pins the version developers *prefer*, not the minimum.
- **Project decisions live in config, not code.** Which folders are historical, which package name is canonical, and which samples are fragments are all choices a project makes, so they're written in `.docs-drift.json`.

## Contributing

Issues and pull requests are welcome. Ran it on real docs? Each verified case, right or wrong, is how the tool improves: see [CASES.md](CASES.md). A new check is one function with the signature `(docs, config) => { findings, notes, stats }`, registered in `src/cli.js`. Run the tests with `npm test`; they use a fake npm registry, so they run offline.

See [LEARN.md](LEARN.md) for a guided walkthrough of the source code.

## License

MIT
