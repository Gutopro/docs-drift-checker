# Learning guide: how docs-drift works

This guide walks through the whole codebase in the order you should read it. Each
section explains what the code does and *why it's built that way*. The why is the
part interviewers ask about.

Plan for about two hours. Keep the source files open next to this guide.

---

## 1. The big picture

**The problem.** Documentation makes claims about the world: "install
`@midnight-ntwrk/wallet@4.0.0`", "see [this page](./x.mdx)", "this contract compiles".
The world keeps changing after the docs are written, so the claims go stale.
That's *drift*.

**The idea.** Find every claim we can check by machine, ask the authority that
knows the answer, and report the claims that turn out false.

```text
 .md/.mdx files
      │
      ▼
 ┌──────────┐   docs = [{ file, lines, inCode, codeBlocks }]
 │ scan.js  │──────────────────────────────┐
 └──────────┘                              │
                     ┌─────────────────────┼─────────────────────┐
                     ▼                     ▼                     ▼
              packages.js             links.js              compact.js
              asks npm                asks the disk         asks the compiler
                     └─────────────────────┼─────────────────────┘
                                           ▼
                          findings = [{ check, rule, severity, file, line, message }]
                                           │
                                           ▼
                                      report.js ──► terminal | JSON | GitHub annotations + summary
                                           │
                                           ▼
                                     cli.js sets the exit code ──► CI passes or fails
```

Two ideas carry the whole design:

1. **Parse once, check many times.** `scan.js` turns files into a data structure,
   and every check reads that structure. Adding a check never means parsing again.
2. **Every check returns the same shape:** `{ findings, notes, stats }`. That's why
   `cli.js` can run them in a loop, and why adding a fourth check means writing one
   function and adding one line to the `CHECKS` registry.

---

## 2. Reading order

### `src/cli.js`: the entry point (start here)

- `parseArgs` comes from `node:util`, so it's built in and needs no `commander` or `yargs`.
  Zero dependencies means nothing to install, nothing to audit, and no supply-chain risk.
- `CHECKS` is a **registry**: a plain object mapping names to functions. That's the
  *strategy pattern* without the jargon.
- **Exit codes are the CI contract.** A CI system reads only one thing: did the
  process exit with 0? We use `1` for "drift found" and `2` for "the tool broke",
  so a misconfigured run never gets mistaken for a docs problem.
- `process.exitCode = 1` instead of `process.exit(1)`: setting the code lets
  pending output finish writing. Calling `exit()` can cut the last lines off.
- The output format switches automatically when `GITHUB_ACTIONS === 'true'`. GitHub
  sets that variable on every runner.

### `src/config.js`: layered configuration

The layering is `defaults < config file < CLI flags`. It's the convention
eslint, prettier, and git all follow, so users already expect it. Note the line that
drops `undefined` flags: without it, a flag the user *didn't pass* would erase their
config file setting. That bug shows up in a lot of real tools.

### `src/scan.js`: turning text into structure

- **`findDocFiles`** is a hand-written recursive directory walk. `withFileTypes: true`
  hands back the file-or-folder type with each entry, which saves a `stat` call per
  file. It **sorts** its output, because deterministic output keeps tests stable and
  makes CI logs comparable between runs.
- **`makeMatcher`** implements a *tiny* glob language (`*` and "pattern with a slash
  matches a path"). Small, documented rules beat a full glob library whose edge
  cases nobody on the team knows.
- **`parseMarkdown`** is the heart of the scanner. It implements the CommonMark rules
  for fenced code blocks:
  - an opening fence is 3 or more `` ` `` or `~`, indented at most 3 spaces
  - the closing fence must use the **same character** and be **at least as long**
  - the word after the fence is the *info string*: language first, then "meta"
  
  Get this wrong and a 4-backtick block that *shows* a 3-backtick example will
  close too early, and every line after it gets misread. The test
  `a longer fence is not closed by a shorter one` guards against that.
- **`inCode[i]`** records, for each line, whether it's inside a code block. The links
  check uses it to skip example links inside code samples.

### `src/checks/packages.js`: asking npm

Read it top to bottom:

1. **`buildPatterns`** builds regexes from the configured scopes. Note the escaping:
   `@midnight-ntwrk` contains `-`, which has a meaning inside regex character
   classes. *Always escape user input before you put it in a regex.*
   The `(?<![\w/])` at the start is a **negative lookbehind**. It stops
   `foo@midnight-ntwrk/x` from matching in the middle of a word.
2. **`extractPackageRefs`** handles three shapes: prose/imports, `npm install x@1.2.3`,
   and package.json lines (`"x": "^1.2.3"`, where we keep `1.2.3` and drop the `^`).
3. **`fetchPackageInfo`** sends `Accept: application/vnd.npm.install-v1+json`. That's
   npm's *abbreviated metadata*, the slim document `npm install` uses. It includes
   the per-version `deprecated` messages we need and skips the READMEs. It's
   much smaller.
4. **`mapLimit`** runs at most 8 requests at a time. Firing 60 requests at once is
   rude to a free public service and can get you rate-limited. Read how it works:
   it starts N "lanes", and each lane keeps pulling the next item until none are left.
   This is a classic concurrency pattern, and interviewers like to ask about it.
5. **`evaluateRefs`** is a **pure function**: data in, findings out, no network.
   That split (I/O at the edges, logic in the middle) is what makes it
   testable with a fake registry.
6. **`applyRename`** exists because of a real discovery. See lesson 3 below.

### `src/semver.js`: comparing versions correctly

Why not compare `"0.9.0" < "0.10.0"` as strings? Because as strings it's **false**:
`"9" > "1"`. Versions are tuples of numbers. Also:

- `2.0.0-rc.1 < 2.0.0` (a prerelease comes *before* its release)
- in `0.x`, a minor bump is breaking (semver spec, item 4), which is why
  `0.21.0 → 0.22.0` is reported as a *breaking* gap

### `src/checks/links.js`: checking what can be checked exactly

The key decision: **only relative `.md`/`.mdx` links are checked.** A route link
like `/docs/guides/x` depends on Docusaurus's routing (slugs, versions, plugins),
so only a full site build can check it properly, and `docusaurus build` already
does. Checking it ourselves would mean either reimplementing Docusaurus or guessing.
We do neither.

Also note how inline code is *blanked out with spaces* instead of removed. Keeping
the line the same length keeps column positions correct, which matters if you ever
report columns.

### `src/checks/compact.js`: asking the compiler

- Only blocks containing `pragma language_version` get compiled. That's our test
  for "this is a complete contract, not a fragment".
- `execFile`, **not** `exec`. `exec` runs a shell, so a crafted file name could
  inject commands. `execFile` runs the program directly with an argument array.
- `--skip-zk` skips proving-key generation: same type-checking, much faster.
- `try/finally` with `rm(..., { recursive: true, force: true })`: temp files get
  cleaned up **even if a compile throws**.
- `summarizeCompilerError` turns `Exception: 17.compact line 1 char 1:` plus the
  following line into `line 1 char 1: language version 0.23.0 mismatch`. The
  reviewer needs *where* and *why*, not our temp file name.

### `src/report.js`: one finding list, many audiences

- **Grouping**: 600 references to one deprecated package should read as one problem
  with 600 locations, not 600 problems.
- **GitHub workflow commands**: printing `::error file=x,line=3::msg` makes GitHub
  draw an annotation on that line of the PR diff. `%`, `\r` and `\n` must be
  escaped, or the message gets cut short.
- **`$GITHUB_STEP_SUMMARY`** is a file GitHub gives each step. Markdown appended to
  it shows up on the run's summary page.

### `action.yml`: packaging as a GitHub Action

- **Composite** action: a bundle of shell steps. No build step, fully readable.
- **Script-injection defence**: inputs go into `env:` and are read as `"$INPUT_X"`.
  Never write `${{ inputs.x }}` directly inside `run:`. GitHub substitutes the text
  *before* bash parses it, so a crafted input becomes code. This is one of the most
  common security bugs in real workflows.
- `$GITHUB_PATH`: appending a folder to this file adds it to `PATH` for later steps.
- The installer URL is **pinned to a release** (`compact-v0.5.3`), not `latest`,
  so a new release can't silently change CI.

### `test/`: proof that it works

- `node --test` is Node's built-in test runner, so there's no Jest or Mocha to install.
- **Test double**: `fakeFetch` stands in for the npm registry. Real-network tests are
  slow, break when offline, and change result whenever someone publishes.
- **Fixtures** (`test/fixtures/docs`) are tiny fake doc sites with known
  problems *planted* in them. Each planted problem has a test that expects it, and
  each tricky non-problem (a link in a code block, a link in inline code, a route
  link) has a test that expects silence. Testing that the tool stays quiet matters as
  much as testing that it complains.
- `.github/workflows/ci.yml` runs the action on the fixtures and **asserts that it
  fails**. That's how you test a tool whose job is to fail.

---

## 3. Lessons from running it on the real Midnight docs

These happened while building this tool. Each one is an interview story.

1. **Historical docs aren't drift.** The first run flagged release notes for
   mentioning old versions, but release notes are *supposed* to. Fix: exclude
   `docs/relnotes` *in config*. The principle: **project-specific judgment belongs in
   config, not code.**
2. **The scanned copy was stale.** The fork was 10 months behind upstream. Always
   check the live source before reporting anything.
3. **npm couldn't answer the question.** The wallet SDK moved from
   `@midnight-ntwrk/` to `@midnightntwrk/` (my PR #1239 fixed one instance by hand),
   but both scopes are still published at the same version, and neither is marked
   deprecated. No registry query can tell which is canonical. Fix: a `renames` map
   the maintainers own. The principle: **when the data can't decide, write the
   human decision down.**
4. **False positives destroy trust.** `@midnight-ntwrk/example-leaderboard-ui` "doesn't
   exist on npm", but it's a private workspace name, so it was never meant to be
   published. Fix: wildcard `ignorePackages`.
5. **The environment can be the bug.** The first Compact run reported 29 failures.
   Every one was `language version mismatch`: the *local compiler* was old, and the docs
   were fine. Fix: pin the compiler (`compact compile +0.36.0`). The principle:
   **a check is only reproducible if its tools are pinned.**
6. **Exact pragmas go stale with every release.** Compiler 0.36.0 implements
   language 0.28. Compiler 0.37.0, released 2026-12-01, implements 0.29. The 28 samples
   pinned to exactly `0.28` will all fail the moment the docs adopt 0.37. That's a
   finding *about the docs process*, not just one page.
7. **Adopt existing conventions.** The docs already mark intentional failures as
   ` ```compact nocompile `. The tool now honours that instead of inventing a new marker.
8. **Verify your own examples.** The README's first "recursion is rejected"
   example *compiled fine*, because the circuit wasn't exported, so the compiler never
   checked it. It was fixed and verified before publishing. The tool's whole point
   applies to its own docs too.

9. **Read the existing CI before proposing new CI.** Midnight's docs already
   compile samples (with a SHA-256-verified installer and a toolchain pinned from
   `support-matrix.json`) and keep `known-failures.json`, where every exception has
   a reason and a removal condition. 8 of the 9 "stale" samples were listed there.
   The genuinely new finding was narrower: their link check runs only on *changed*
   files, so links broken by a moved *target* slip through. **Know what's already
   covered, then contribute the gap.**
10. **Fix the cause, not only the symptom.** The broken links were valid in the source
   repo and broke only when the sync copied them into a different folder layout.
   Editing the pages alone would have been undone by the next sync, so the fix
   (#1753) also patches the sync step.

---

## 4. Exercises

Do them in order. Each builds on the last. Run `npm test` after every change.

1. **Warm-up.** Add a `--quiet` flag that prints only the final summary line.
2. **Test first.** Add a fixture with a link written as `[x](<./has space.md>)`. Does
   it work? Write the test first, then fix the code if it fails.
3. **New rule.** Report `pragma-exact` (warning) for Compact samples whose pragma is
   an exact version (`0.28`) instead of a range (`>= 0.28`). Lesson 6 is the motivation.
4. **Multi-file samples.** The zk-loan tutorial imports `schnorr.compact`, and the
   same page contains a block titled `title="contract/schnorr.compact"`. Make the
   compact check write titled blocks from the same page into one temp folder by
   their title, so those imports resolve. That turns `compile-skipped` into a real result.
5. **Anchors.** `./page.mdx#some-heading` is checked for the file but not the
   heading. Generate heading slugs the way Docusaurus does and check them too.
6. **External links.** Add an opt-in `external-links` check that sends HEAD requests
   with `mapLimit`, a timeout, and a retry. Think about why it should never run on
   every PR (hint: other people's servers go down).
7. **SARIF output.** Add `--format sarif` so findings appear in GitHub's code
   scanning tab. Read the SARIF spec and decide what maps to `ruleId`, `level`, and
   `locations`.

---

## 5. Explaining it in an interview (60 seconds)

> "Docs drift is the gap between what documentation says and what's actually true. I
> built a zero-dependency CLI and GitHub Action that checks every machine-verifiable
> claim in a docs site against its source of truth: the npm registry for package
> names and versions, the filesystem for links, and the real compiler for code
> samples. On the Midnight docs it found links that the automated release sync had
> silently broken. Their link check only looks at files a PR changes, so a link whose
> *target* moved never gets re-checked. I traced it to the sync script and fixed both
> the pages and the script (midnight-docs #1753). The hardest part wasn't detection, it was avoiding false positives:
> historical release notes, private workspace packages, intentionally failing samples,
> and an outdated local compiler all looked like bugs. I solved each with explicit,
> documented config instead of hidden heuristics, because a docs linter
> people stop trusting gets switched off."
