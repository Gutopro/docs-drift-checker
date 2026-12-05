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

### Step 4: Look for the root cause (and get it partly wrong)

We knew the pages were copied in, and that the link is correct in the Compact repository (Lesson 3, Part C). Then we went looking for the copy step, and found a workflow file in the Midnight docs repository, `apis.yml`, that copies those pages. We **assumed** that was the sync.

It wasn't. We never checked that `apis.yml` actually ran that step successfully, and we never looked for a sync on the **Compact** side. The copy that really runs is `generate-docs.yml` in the Compact repository.

> **Why this matters:** "I found a file that does X" is not the same as "this file is what does X". Follow the trail to **who actually writes the files**, and confirm it runs.

### Step 5: The first version of the PR

Based on that assumption, the first version changed 3 files:
- 2 lines: fix the links on the two pages
- 4 lines in `apis.yml`: rewrite the link after each copy

docs-drift reported **0** broken links afterwards (2 before), and `apis.yml` was still valid YAML. The evidence was real, but it proved the wrong fix: the page edits would be lost at the next real sync, and the `apis.yml` change was on a step that never got as far as running it.

### Step 6: Review: the maintainer knew something we didn't

A maintainer (oduameh) reviewed it. They confirmed the bug (both links 404 on the live site), then explained the catch:
- The pages are copied by the Compact repository's sync, not by `apis.yml`, so edits here last only until the next sync.
- The Compact team was already adding link rewriting to that sync (LFDT-Minokawa/compact#1006), and the maintainer offered to ask them to cover this link.
- What **this** repository can do is add a redirect in `vercel.json`, the same way `/compact/writing.mdx` is already redirected.

> **Why:** maintainers know their project's history and plumbing better than any contributor. A review isn't a verdict on you; it's free expert knowledge.

### Step 7: Change the PR, in new commits

We said thanks, admitted the mistake plainly, and switched the PR over **without force-pushing**:
- `d5e24d8` reverts the page edits and the `apis.yml` lines
- `17f6b8f` adds the redirect next to the existing `/compact/writing.mdx` one, in the same format

The PR now changes **1 file, 5 lines**. The checks were done again for the new change: `vercel.json` still parses as valid JSON, no other redirect uses the source `/ledger-adt.mdx`, and existing redirects already point at the same destination.

> **Why:** the smallest change that works **in this repository** wins. The full fix belongs to the Compact team; this PR protects readers until then.

### Step 8: Rewrite the description to match

The PR description (using their template) was rewritten for the new change. It answers, in order:
- **What** is broken? (The link resolves to `/ledger-adt.mdx`, which 404s.)
- **Why** did it break? (Copied by `generate-docs.yml` into a different folder layout.)
- **What** does this PR change? (One redirect, and why it survives syncs.)
- **What** happened to the earlier commits? (Reverted following review, and why.)
- **How** was it verified? (Honest, including the one checklist item **not** done: a local preview, which can't exercise Vercel redirects anyway, with the checks done instead.)

Read the real one: https://github.com/midnightntwrk/midnight-docs/pull/1753

### Step 9: The waiting parts

Along the way:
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
4. **Fix the cause, not just the symptom**, and find out who actually owns the cause before changing it.
5. **Pin your tools**, or results depend on whose computer runs them.
6. **The environment can be the bug.** Many identical errors point to one shared cause.
7. **Check what the team already knows** before reporting.
8. **Adopt existing conventions** (`nocompile`), don't invent new ones.
9. **Verify your own examples**: a docs tool's own docs must be correct too.
10. **Small, proven, well-explained changes** get merged.
11. **Treat review as information.** Say what you got wrong, change the PR, and thank the reviewer.

## Part F: Explaining it in an interview (60 seconds)

Practise saying this out loud until it sounds like you, then put it into your own words:

> "Docs drift is the gap between what documentation says and what's actually true. Packages get renamed, compilers change, pages move, and nobody gets an error message, so readers just get stuck. I built docs-drift, a zero-dependency command-line tool and GitHub Action that checks every claim it can verify against the real source of truth: npm for package names and versions, the filesystem for links, and the actual compiler for code samples.
>
> On the Midnight docs it found links that an automatic sync had silently broken. Their existing link check only looked at files a PR changed, so a link whose *target* moved was never re-checked. My first fix edited the pages and what I thought was the sync script, but a maintainer pointed out the real sync lives in the Compact repository, where that team was already fixing it. So I changed PR #1753 to a redirect that protects readers until then. The lesson I took away: find out who actually writes a file before you fix it.
>
> The hardest part wasn't finding problems; it was not reporting false ones. Release notes, private example packages, deliberately failing samples, and even my own outdated compiler all looked like bugs. I handled each with explicit settings instead of hidden guesses, because a checker people stop trusting gets switched off."

**Questions an interviewer might ask, and where the answers are:**
- "How do you avoid false positives?" → Lessons 1, 2 (Part D), 4 (Part D)
- "Why zero dependencies?" → Lesson 5, Part F
- "How do you test something that talks to the internet?" → Lesson 7, Part D
- "Tell me about a security issue in CI." → Lesson 6, Part E
- "Tell me about a contribution to someone else's project." → this lesson, Part C
- "Tell me about a time you were wrong." → this lesson, Part C, Steps 4–7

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

Lines starting with `-` were removed; lines starting with `+` were added. That shows only the latest commit, the redirect. To see the whole story, commit by commit, run:

```bash
git log -p -3 guto-fix-stdlib-ledger-adt-link
```

Find the first fix (pages and `apis.yml`), the commit that undoes it, and the 5 new lines in `vercel.json`.

**Step 3. Read the real PR** in your browser: https://github.com/midnightntwrk/midnight-docs/pull/1753. Compare the description with Part C, Step 8, and read the maintainer's review.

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
3. The first version of PR #1753 edited the 2 pages and `apis.yml`. Why did it end up changing only `vercel.json`?
4. Name the checks done for the redirect version of the PR.
5. Why is the npm-check proposal an issue and not a pull request?
6. Say the 60-second interview explanation out loud, in your own words, without reading it.

---

**You've finished the course.** Go back to the [picture on the course home page](../LEARN.md#the-whole-project-in-one-picture). Every box in it should now make sense. If one doesn't, that's the lesson to re-read.
