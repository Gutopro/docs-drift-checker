# Learn how docs-drift works: a course for complete beginners

Welcome. This course teaches you everything about this project from zero: what problem it solves, every idea the code uses, how it runs automatically on GitHub, and how it was used to contribute a real fix to the Midnight Network documentation.

You don't need to know anything in advance. Every technical word is explained the first time it appears, and again in the [glossary](#glossary) at the bottom of this page.

---

## How to study this course

1. **One lesson at a time.** Each lesson takes 20 to 40 minutes. Don't rush ahead. Lesson 5 makes sense only once Lessons 1 to 4 do.
2. **Type the commands yourself.** Every lesson has a "Try it yourself" section. Don't copy and paste. Typing is how your hands learn.
3. **Answer the check questions before you read the answers.** Writing a wrong answer and then correcting it teaches you more than reading the right one. Answers are in [learn/answers.md](learn/answers.md).
4. **Get stuck, then get unstuck.** If a command gives a different result than the lesson shows, that's a learning opportunity: read the message slowly, then ask.

All commands assume you're in the project folder. Start every session with:

```bash
cd ~/docs-drift-checker
```

---

## The course

| # | Lesson | The question it answers | Time |
|---|---|---|---|
| 1 | [What docs drift is, and what the tool reads](learn/01-what-is-docs-drift.md) | What problem are we solving? What does a docs file look like to a program? | 20 min |
| 2 | [Packages, npm, and version numbers](learn/02-packages-and-versions.md) | Why does `4.1.1` vs `5.0.1` matter? How does the tool ask npm? | 35 min |
| 3 | [Links and file paths](learn/03-links-and-paths.md) | What does `../../ledger-adt.mdx` mean, and how did it break? | 25 min |
| 4 | [Compilers and code samples](learn/04-compilers-and-code-samples.md) | How can a program tell whether a code example still works? | 30 min |
| 5 | [How the tool is organized](learn/05-how-the-tool-is-organized.md) | Why is the code split into scan, check, and report? | 40 min |
| 6 | [Automation: CI and GitHub Actions](learn/06-automation-ci.md) | How does the tool run by itself on every change? | 35 min |
| 7 | [Tests](learn/07-tests.md) | How do we prove the tool works, and keeps working? | 30 min |
| 8 | [Working with an open source team](learn/08-working-with-open-source.md) | Fork, branch, pull request, issue: the story of Midnight PR #1753 | 35 min |

When you finish all eight, you'll be able to explain every line of this project, and talk about it confidently in a job interview. Lesson 8 ends with exactly how to do that.

---

## The whole project in one picture

Come back to this picture after each lesson. Every lesson explains one part of it, and by Lesson 5 the whole picture will make sense.

```text
   Your docs (.md and .mdx files)
              │
              ▼
      ┌───────────────┐
      │    scan.js    │   reads every file and splits it into lines,
      │               │   links, and code blocks           (Lesson 1, 5)
      └───────┬───────┘
              │
   ┌──────────┼──────────────────────┐
   ▼          ▼                      ▼
packages.js  links.js             compact.js
asks npm     asks the hard disk   asks the compiler
(Lesson 2)   (Lesson 3)           (Lesson 4)
   └──────────┼──────────────────────┘
              ▼
      a list of "findings" (problems found)
              │
              ▼
      ┌───────────────┐
      │   report.js   │   shows them to people: terminal or GitHub
      └───────┬───────┘                                    (Lesson 5)
              ▼
      cli.js sets the exit code: 0 = all good, 1 = problems found
              │
              ▼
      GitHub Actions turns that into a green ✔ or red ✖   (Lesson 6)
```

---

## Glossary

Words are grouped by the lesson that introduces them.

**Lesson 1**
- **Documentation (docs):** writing that explains how to use software.
- **Drift:** docs slowly becoming wrong because the software changed and the docs didn't.
- **Markdown:** a way of writing formatted text with plain symbols. `# Title` makes a heading, `[text](target)` makes a link.
- **`.md` / `.mdx`:** Markdown files. `.mdx` files can also contain website components.
- **Code block:** a box of example code in a doc, opened and closed with three backticks (```` ``` ````).
- **Inline code:** a short piece of code inside a sentence, wrapped in single backticks, like `` `npm install` ``.
- **Fixture:** a small fake file made on purpose for testing.
- **Terminal:** the text window where you type commands.
- **Exit code:** a number a program returns when it finishes. `0` means success. Anything else means something went wrong.

**Lesson 2**
- **Package:** a bundle of code someone published so others can reuse it.
- **npm:** the main public library of JavaScript packages, and the command for installing them.
- **Registry:** the server that stores every npm package and answers questions about it.
- **Scope:** the `@name/` at the start of a package name. It groups an organisation's packages, like `@midnight-ntwrk/`.
- **Version:** a number like `4.1.1` that identifies one release of a package.
- **Semantic versioning (semver):** the convention that versions are `MAJOR.MINOR.PATCH`, and that a MAJOR change can break your code.
- **Pin:** writing an exact version in the docs, like `wallet@4.0.0`.
- **Deprecated:** marked by its authors as "don't use this any more".
- **dist-tag:** a label on a version. `latest` is the one people get by default.
- **API:** a way for one program to ask another program questions.
- **JSON:** a common text format for data, made of `{ "key": "value" }` pairs.

**Lesson 3**
- **Path:** the address of a file, like `docs/guides/install.mdx`.
- **Relative path:** an address that starts from where you are now. `./` means "this folder" and `../` means "one folder up".
- **Absolute path:** an address that starts from the top, like `/home/guto/...`.
- **Route:** a page address on a website, like `/docs/guides/x`. It isn't a file on disk.
- **Anchor:** the `#part` at the end of a link that jumps to a heading on a page.
- **Sync:** an automatic copy of files from one place to another.

**Lesson 4**
- **Compiler:** a program that checks code and translates it into something a computer can run.
- **Compact:** Midnight's programming language for smart contracts.
- **Smart contract:** a program that runs on a blockchain.
- **Pragma:** a line at the top of a Compact file saying which language version it's written for.
- **Toolchain:** the set of tools (here, the Compact compiler) at one specific version.

**Lesson 5**
- **Function:** a named, reusable piece of code that takes inputs and gives back a result.
- **Module:** one file of code that other files can import from.
- **Data structure:** a planned shape for organising information, like a list of findings.
- **Finding:** one problem the tool found: which check, how serious, which file, which line, what's wrong.
- **Severity:** how serious a finding is: `error`, `warning`, or `info`.
- **Config (configuration):** settings that change how a tool behaves without changing its code.
- **Dependency:** someone else's code your project needs. docs-drift has none on purpose.

**Lesson 6**
- **CI (continuous integration):** computers that automatically check every change to a project.
- **GitHub Actions:** GitHub's CI system.
- **Workflow:** a file in `.github/workflows/` that tells GitHub Actions what to do and when.
- **Runner:** the temporary computer GitHub uses to run a workflow.
- **Annotation:** a message GitHub shows on a specific line of code in a pull request.

**Lesson 7**
- **Test:** a small program that checks that another program behaves correctly.
- **Assertion:** one statement inside a test, like "this should equal 3".
- **Fake (test double):** a stand-in for something real, like a pretend npm, used so tests stay fast and predictable.
- **Regression:** something that used to work and broke again. Tests catch regressions.

**Lesson 8**
- **Git:** a tool that records every change to a project's files.
- **Commit:** one saved snapshot of changes, with a message explaining them.
- **Repository (repo):** a project folder tracked by Git, often stored on GitHub.
- **Fork:** your own copy of someone else's repository on GitHub.
- **Branch:** a separate line of work inside a repository.
- **Pull request (PR):** a request asking a project to accept your changes.
- **Issue:** a public note on a project describing a problem or an idea.
- **Maintainer:** a person responsible for a project, who decides what gets accepted.
- **Upstream:** the original repository that your fork was copied from.
