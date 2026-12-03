# Lesson 5: How the tool is organized

[Back to course home](../LEARN.md) · Previous: [Lesson 4](04-compilers-and-code-samples.md) · Next: [Lesson 6: Automation: CI and GitHub Actions](06-automation-ci.md)

**By the end of this lesson you will be able to:**
- explain what a function, a module, and a data structure are
- name every file in `src/` and say what job it does
- follow one finding from the moment it's discovered to the moment it's printed
- explain why the code is split up the way it is

Lessons 1 to 4 were about *what* the tool checks. This lesson is about *how* the code is arranged, which is the part that makes it easy (or hard) to understand and change.

---

## Part A: Three words you need

**A function** is a named, reusable piece of code. It takes **inputs** and gives back a **result**. Like a kitchen appliance: a blender takes fruit in and gives smoothie back.

```js
function add(a, b) {   // name: add; inputs: a and b
  return a + b;        // result: their sum
}
add(2, 3);             // gives back 5
```

**A module** is one file of code. A module can **export** functions (offer them to others) and **import** functions from other modules (use what others offer):

```js
// in semver.js
export function compareVersions(a, b) { ... }

// in packages.js
import { compareVersions } from '../semver.js';
```

**A data structure** is a planned shape for information. In JavaScript the most common shape is an **object**: named pieces of information inside `{ }`.

```js
{ name: 'Guto', city: 'Abuja' }
```

## Part B: The factory line

docs-drift works like a **factory assembly line**. Each station does **one** job and passes its work to the next:

```text
 ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
 │ 1. SETUP │ →  │ 2. READ  │ →  │ 3. CHECK │ →  │ 4. REPORT│ →  │ 5. VERDICT│
 │ config.js│    │ scan.js  │    │ checks/  │    │ report.js│    │  cli.js  │
 └──────────┘    └──────────┘    └──────────┘    └──────────┘    └──────────┘
  load the        find files,      ask npm,         show results    exit code
  settings        split them       disk, compiler   to people       0, 1 or 2
                  into parts
```

`cli.js` is the **manager**: it walks the work from station to station.

### Every file and its one job

| File | Station | Its one job | Key functions |
|---|---|---|---|
| `src/cli.js` | manager | read your command, run each station, set the exit code | `main` |
| `src/config.js` | 1. setup | combine default settings, the settings file, and your command options | `loadConfig` |
| `src/scan.js` | 2. read | find doc files, split each into lines and code blocks | `findDocFiles`, `parseMarkdown`, `loadDocs` |
| `src/checks/packages.js` | 3. check | npm checks (Lesson 2) | `extractPackageRefs`, `fetchPackageInfo`, `evaluateRefs`, `checkPackages` |
| `src/semver.js` | (helper) | compare version numbers correctly (Lesson 2) | `compareVersions`, `isBreakingBehind` |
| `src/checks/links.js` | 3. check | link checks (Lesson 3) | `extractLinks`, `checkLinks` |
| `src/checks/compact.js` | 3. check | compile checks (Lesson 4) | `extractContracts`, `checkCompact` |
| `src/report.js` | 4. report | turn findings into text for people, or messages for GitHub | `formatText`, `formatAnnotations`, `formatSummary` |

**Why split it like this?** Each file has **one** reason to change:
- If npm changes how it answers, you only touch `packages.js`.
- If you want a new output format, you only touch `report.js`.
- If you want a new check, you add **one new file**, and every other station keeps working unchanged.

Programmers call this **separation of concerns**: each part worries about one thing only.

## Part C: The two shapes that hold it all together

The whole design rests on two data shapes. Learn these two and you understand the whole program.

### Shape 1: a "doc", made by station 2 (scan.js)

For each file, `scan.js` produces:

```js
{
  file: 'test/fixtures/docs/index.md',     // where it came from
  lines: ['# Fixture docs', '', 'See the ...', ...],   // every line of text
  inCode: [false, false, false, ..., true, true, true, ...],  // is line N inside a code block?
  codeBlocks: [
    { lang: 'bash', meta: '', startLine: 7, content: 'npm install @acme/widget@1.0.0' },
    { lang: 'md',   meta: '', startLine: 11, content: '[inside a code block](./also-ghost.md)' },
  ],
}
```

**Read once, check many times.** All three checks use this same shape. None of them reads files from disk themselves. That's faster, and it means the tricky Markdown rules (Lesson 1) live in **one** place.

### Shape 2: a "finding", made by station 3 (each check)

Every problem found, by any check, has exactly the same shape:

```js
{
  check: 'links',                       // which check found it
  rule: 'broken-relative-link',         // which rule was broken
  severity: 'error',                    // error, warning, or info
  file: 'test/fixtures/docs/index.md',  // where
  line: 3,                              // which line
  message: 'link target "./guides/nope.mdx#intro" does not exist',   // what's wrong
}
```

And every check function gives back the same package:

```js
{ findings: [ ...findings... ], notes: [ ...messages... ], stats: { ...counts... } }
```

**Because every check speaks the same language**, `cli.js` can treat them all alike. Here's the real line that lists them:

```js
const CHECKS = { packages: checkPackages, links: checkLinks, compact: checkCompact };
```

That's a **registry**: a lookup table from a name to a function. To add a fourth check, you write one function that returns `{ findings, notes, stats }` and add one entry to this line. Nothing else changes.

## Part D: Follow one finding all the way through

Let's follow the broken link from Lesson 1, from start to finish. Open each file as we go.

**1. You type:** `node src/cli.js test/fixtures/docs`

**2. `cli.js` → `config.js`.** `loadConfig` combines three layers of settings, each overriding the one before:

```text
built-in defaults   <   .docs-drift.json file   <   options you typed
(lowest priority)                                    (highest priority)
```

There's no `.docs-drift.json` here, so the defaults apply: run the `packages` and `links` checks, and fail on `error`.

**3. `cli.js` → `scan.js`.** `findDocFiles` walks the folder and finds 2 files. `loadDocs` reads them, and `parseMarkdown` turns each into a **doc** (Shape 1).

**4. `cli.js` → each check.**
- `checkPackages` finds no `@midnight-ntwrk` names in the fixture, so it returns no findings.
- `checkLinks` finds 3 file links. Two exist, but `./guides/nope.mdx` doesn't, so it creates **one finding** (Shape 2).

**5. `cli.js` → `report.js`.** `formatText` turns the finding into the line you saw:

```text
✖ [links/broken-relative-link] link target "./guides/nope.mdx#intro" does not exist
    test/fixtures/docs/index.md:3
```

If 600 findings share the same problem, `report.js` **groups** them, so you read one problem with 600 locations instead of 600 separate problems.

**6. `cli.js` decides the verdict.** Is any finding at least as serious as the `failOn` setting (`error`)? Yes, so the exit code is `1`.

## Part E: Settings (config) and why judgement lives there

Some decisions **can't** be made by code, because they depend on the project:
- Release notes are *supposed* to mention old versions, so they shouldn't be checked.
- `@midnight-ntwrk/example-*` packages are private examples, never published.
- The wallet SDK's correct scope is a team decision (Lesson 2).

These go in a settings file, `.docs-drift.json`. See the real one for Midnight in `examples/midnight-docs.docs-drift.json`:

```json
{
  "include": ["docs", "sdks", "academy"],
  "exclude": ["node_modules", ".git", "build", ".docusaurus", "_*", "docs/relnotes", "api-reference"],
  "packageScopes": ["@midnight-ntwrk", "@midnightntwrk"],
  "renames": { "@midnight-ntwrk/wallet-sdk-": "@midnightntwrk/wallet-sdk-" },
  "ignorePackages": ["@midnight-ntwrk/example-*"],
  "checks": ["packages", "links"],
  "failOn": "error"
}
```

> **Lesson:** the code holds the **rules that are always true**. The settings hold the **judgement calls a project makes**. Keep them apart, and the same tool works for any project.

## Part F: Why zero dependencies?

Most projects install dozens of other people's packages. docs-drift installs **none**. It uses only what comes built into Node.js. That means:
- nothing to install before you can run it
- nothing that can break when someone else's package changes
- nothing you can't read: every line that runs is in this repository

It's also why it's a good project to learn from: **there's no hidden magic.**

## Part G: Try it yourself

**Step 1. See the findings as raw data.** The `json` format prints findings exactly as the program holds them in memory:

```bash
node src/cli.js test/fixtures/docs --format json
```

Find the `findings` list and compare it with Shape 2 above. Find the `stats` section: how many links were checked?

**Step 2. Change a setting from the command line.** Run only the links check:

```bash
node src/cli.js test/fixtures/docs --check links
```

**Step 3. Change the verdict without changing the findings:**

```bash
node src/cli.js test/fixtures/docs --fail-on none
echo $?
```

Same finding printed, but the exit code is now `0`. The **findings** and the **verdict** are separate decisions.

**Step 4. Break it on purpose:**

```bash
node src/cli.js test/fixtures/docs --check bogus
echo $?
```

You'll see `unknown check "bogus"`, and exit code `2`. That's different from `1`:
- `1` means "I worked correctly, and I found problems in your docs"
- `2` means "I couldn't do my job" (here, because of a bad option)

Keeping those apart means a typo in a setting is never mistaken for a docs problem.

**Step 5. Read the manager.** Open `src/cli.js` and read the function `main` from top to bottom. You should now recognise every step from Part D. Find:
- where `loadConfig` is called
- the `for` loop that runs each check
- the line that sets `process.exitCode = 1`

---

## What you learned

- A **function** turns inputs into a result. A **module** is a file of functions. An **object** holds named information.
- The tool is a **factory line**: setup, read, check, report, verdict. Each file has **one job**.
- Two shapes hold it together: the **doc** (what was read) and the **finding** (what's wrong).
- Every check returns the same shape, so new checks plug in with **one line**.
- **Code** holds the rules; **settings** hold a project's judgement calls.
- Exit codes: `0` all fine, `1` problems found, `2` the tool itself couldn't run.

## Check your understanding

Answers: [answers.md](answers.md#lesson-5).

1. What is the one job of `scan.js`? Of `report.js`?
2. Why do all checks use the "doc" shape instead of reading the files themselves?
3. You want to add a check for spelling mistakes. Which files must you change?
4. Settings come from three places. Which wins if they disagree?
5. What's the difference between exit code `1` and exit code `2`, and why does it matter?
6. Why is "don't check `docs/relnotes`" in the settings file and not in the code?

---

Next: [Lesson 6: Automation: CI and GitHub Actions](06-automation-ci.md)
