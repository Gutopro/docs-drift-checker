# Lesson 8: Working with an open source team

[Back to course home](../LEARN.md) · Previous: [Lesson 7](07-tests.md)

**By the end of this lesson you will be able to:**
- explain Git, commits, repositories, forks, branches, pull requests, and issues
- retell, step by step, how Midnight docs PR #1753 was made, and why each step mattered
- explain when to open an issue instead of a pull request
- explain this whole project in a job interview in 60 seconds

---

## Part A: Git, in plain words

**Git** records every change to a project's files, like the "version history" in Google Docs, but much more powerful.

| Word | Meaning | Everyday comparison |
|---|---|---|
| **repository (repo)** | a project folder tracked by Git | a notebook with full edit history |
| **commit** | one saved snapshot of changes, with a message saying why | a dated, signed entry in the notebook |
| **branch** | a separate line of work | a photocopy where you try an idea without touching the original |
| **main** | the official branch | the original notebook |

You've already used Git in this course: `git checkout test/fixtures/docs/index.md` meant "throw away my changes to this file and restore the last committed version".

## Part B: GitHub and contributing to someone else's project

**GitHub** is a website that stores Git repositories online. You can't change someone else's repository directly; you **ask** them to accept your change. Here's the process:

```text
  midnightntwrk/midnight-docs     ← "upstream": the original project
            │
            │  1. FORK: make your own copy on GitHub
            ▼
  Gutopro/midnight-docs           ← your fork
            │
            │  2. BRANCH: a separate line of work for this one change
            │  3. COMMIT: save your change with a clear message
            │  4. PUSH: upload the branch to your fork
            ▼
  5. PULL REQUEST: "Please pull my branch into your project"
            │
            ▼
  Maintainers review → they ask for changes, or they merge it
```

- **Upstream**: the original project.
- **Fork**: your copy, where you're allowed to make changes.
- **Pull request (PR)**: a request for the maintainers to accept your branch. It shows exactly what changed, and people discuss it there.
- **Maintainers**: the people responsible for the project. They decide what gets accepted.
- **Issue**: a public note describing a problem or an idea. Nothing changes in the code; it starts a conversation.

## Part C: The story of PR #1753, step by step

Here is exactly what happened, with the reason for each step. This order is how experienced contributors work.

### Step 1: Read the rules before touching anything

The repository's `CONTRIBUTING.md` file says how they want contributions made. Among other things, it asks that branch names start with a short name tag (like `guto-…`), and that you check for existing issues first. The repository also has a **template** for pull request descriptions.

> **Why:** maintainers review many PRs. Following their rules shows respect, and makes your PR faster to review.

### Step 2: Check that nobody is already working on it

We searched open PRs and issues for `ledger-adt`. We found PR #1743, which copies Compact compiler docs into the repository. That told us something crucial: **the broken pages are copied from somewhere else.**

> **Why:** duplicate work wastes everyone's time. And searching often teaches you something you didn't know.

### Step 3: Read what they already have

The repository already had a sample compiler (`compile-doc-samples.yml`) and two link checkers. Reading them showed:
- 8 of the 9 stale samples were already listed as **known**, each with a reason.
- Their link checker only checks **files a PR changes**, so links broken by a moved **target** slip through (Lesson 3).

> **Why:** before you propose something, know what exists. The genuinely useful contribution is the **gap**, not a duplicate.

### Step 4: Find the root cause

We followed the trail:
1. The workflow file `apis.yml` **deletes and re-copies** the standard library pages from the Compact compiler repository.
2. In that repository, the link `../../ledger-adt.mdx` is correct (Lesson 3, Part C).
3. The copy lands in a different folder layout, which breaks the link.

> **Why:** if we had only fixed the pages, the next copy would have broken them again.

### Step 5: Make the smallest correct change

The PR changes exactly 3 files and 6 lines:
- 2 lines: fix the links on the two pages (so the website is correct **now**)
- 4 lines in `apis.yml`: after copying, rewrite the link automatically (so it **stays** correct)

> **Why:** small PRs are easy to review and quick to merge. A PR that also "tidies up" other things is harder to say yes to.

### Step 6: Prove it works

Three checks before opening the PR:
1. docs-drift reported **0** broken links in `docs/compact` (2 before the change).
2. We ran the **exact** new line from `apis.yml` on the original files. The result was identical, byte for byte, to our fix, so the next copy will produce the same correct result.
3. We confirmed `apis.yml` is still valid YAML.

> **Why:** "I think it works" isn't enough. Show the evidence in the PR, so reviewers don't have to redo your work.

### Step 7: Write a description that answers the reviewer's questions

The PR description (using their template) answers, in order:
- **What** does it fix?
- **Why** did it break? (Copied into a different folder layout.)
- **Why** wasn't it caught? (Only changed files get checked.)
- **What** exactly changed, and why that target?
- **How** was it verified? (Honest, including the one checklist item **not** done: a local preview of the site, with the checks done instead.)

Read the real one: https://github.com/midnightntwrk/midnight-docs/pull/1753

### Step 8: Wait, respond, and don't force-push

After opening it:
- **CLA** (Contributor License Agreement, a legal agreement that lets the project use your contribution): already signed from earlier PRs, so it passed.
- Their checks showed "action required": GitHub makes a maintainer approve automated runs for PRs from forks. That's normal.
- **Vercel failed**: Vercel builds a preview of the website, and it needs permission for PRs from forks. Another contributor's PR showed the same thing, so it wasn't caused by us.

`CONTRIBUTING.md` says **don't force-push**: if reviewers ask for changes, add **new** commits, so they only need to re-read what changed.

## Part D: Issue or pull request?

We also drafted an **issue** (in `~/midnight-docs-issue-draft.md`) proposing a check for npm package names and versions in guides. Why an issue and not a PR?

| Use a pull request when… | Use an issue when… |
|---|---|
| the fix is clear and small | it changes how the team works |
| any reasonable maintainer would say yes | the maintainers need to decide first |
| e.g. a broken link | e.g. adding a new automatic check to their CI |

Adding a check to someone's CI is **their decision**. An issue lets them say "yes, please" (or "no, because…") **before** you spend days building it.

The issue was also written carefully:
- It uses **their** source of truth (`support-matrix.json`), not docs-drift's settings.
- It **asks** about the stale version pin instead of calling it a bug, because the page may be waiting on a planned update.
- It proposes a script in **their** style, with their habits (a known-exceptions file with reasons, and failing safely if npm is down).

> **Lesson:** make it easy for maintainers to say yes. Fit into their project; don't ask them to fit into yours.

## Part E: The lessons of the whole course, in one list

1. **Never guess; ask the authority**: npm, the disk, the compiler.
2. **Knowing what not to report** is as important as what to report.
3. **When the data can't decide, write the human decision down** in settings.
4. **Fix the cause, not just the symptom.**
5. **Pin your tools**, or results depend on whose computer runs them.
6. **The environment can be the bug.** Many identical errors point to one shared cause.
7. **Check what the team already knows** before reporting.
8. **Adopt existing conventions** (`nocompile`), don't invent new ones.
9. **Verify your own examples**: a docs tool's own docs must be correct too.
10. **Small, proven, well-explained changes** get merged.

## Part F: Explaining it in an interview (60 seconds)

Practise saying this out loud until it sounds like you, then put it into your own words:

> "Docs drift is the gap between what documentation says and what's actually true. Packages get renamed, compilers change, pages move, and nobody gets an error message, so readers just get stuck. I built docs-drift, a zero-dependency command-line tool and GitHub Action that checks every claim it can verify against the real source of truth: npm for package names and versions, the filesystem for links, and the actual compiler for code samples.
>
> On the Midnight docs it found links that an automatic sync had silently broken. Their existing link check only looked at files a PR changed, so a link whose *target* moved was never re-checked. I traced it to the sync script and fixed both the pages and the script, in PR #1753.
>
> The hardest part wasn't finding problems; it was not reporting false ones. Release notes, private example packages, deliberately failing samples, and even my own outdated compiler all looked like bugs. I handled each with explicit settings instead of hidden guesses, because a checker people stop trusting gets switched off."

**Questions an interviewer might ask, and where the answers are:**
- "How do you avoid false positives?" → Lessons 1, 2 (Part D), 4 (Part D)
- "Why zero dependencies?" → Lesson 5, Part F
- "How do you test something that talks to the internet?" → Lesson 7, Part D
- "Tell me about a security issue in CI." → Lesson 6, Part E
- "Tell me about a contribution to someone else's project." → this lesson, Part C

## Part G: Try it yourself

**Step 1. See the history of this project:**

```bash
cd ~/docs-drift-checker
git log --oneline
```

Each line is a commit: a short code (its ID) and its message. Pick one and see exactly what it changed:

```bash
git show --stat <the-code-from-the-line>
```

**Step 2. Look at the PR's change yourself:**

```bash
cd ~/midnight-docs
git log --oneline -1 guto-fix-stdlib-ledger-adt-link
git show guto-fix-stdlib-ledger-adt-link
```

Lines starting with `-` were removed; lines starting with `+` were added. Find the two link fixes and the 4 new lines in `apis.yml`.

**Step 3. Read the real PR** in your browser: https://github.com/midnightntwrk/midnight-docs/pull/1753. Compare the description with Part C, Step 7.

**Step 4. Read the issue draft:**

```bash
cat ~/midnight-docs-issue-draft.md
```

Find the sentence that **asks** instead of accusing. Find the paragraph that uses their `support-matrix.json`.

---

## What you learned

- **Git** records changes as **commits** on **branches** inside a **repository**.
- To contribute: **fork → branch → commit → push → pull request**.
- Read the rules, check for duplicates, read what exists, find the root cause, make the smallest change, prove it, explain it.
- Use an **issue** when the maintainers need to decide; use a **PR** when the fix is clear.
- Make it easy for maintainers to say yes.

## Check your understanding

Answers: [answers.md](answers.md#lesson-8).

1. What's the difference between a fork and a branch?
2. Why did we read `CONTRIBUTING.md` and search existing PRs before changing anything?
3. PR #1753 changes 3 files. Why not just the 2 pages with the broken link?
4. Name the three checks that were done before opening the PR.
5. Why is the npm-check proposal an issue and not a pull request?
6. Say the 60-second interview explanation out loud, in your own words, without reading it.

---

**You've finished the course.** Go back to the [picture on the course home page](../LEARN.md#the-whole-project-in-one-picture). Every box in it should now make sense. If one doesn't, that's the lesson to re-read.
