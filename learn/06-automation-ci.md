# Lesson 6: Automation: CI and GitHub Actions

[Back to course home](../LEARN.md) · Previous: [Lesson 5](05-how-the-tool-is-organized.md) · Next: [Lesson 7: Tests](07-tests.md)

**By the end of this lesson you will be able to:**
- explain what CI is and why teams rely on it
- read a GitHub Actions workflow file line by line
- explain how docs-drift becomes a reusable "Action" anyone can use
- spot a common security mistake in workflow files

---

## Part A: What is CI?

So far you've run docs-drift by typing a command. But people forget. And drift happens even when nobody is working on the docs (Lesson 1).

**CI** stands for **continuous integration**: computers that automatically check every change to a project. Think of a **smoke detector**. You don't remember to check for fire every hour; the detector checks constantly and makes a noise when something's wrong.

**GitHub Actions** is GitHub's CI system. You give it instructions in a **workflow** file, and it runs them on a fresh, temporary computer called a **runner**.

## Part B: The exit code is everything

Remember `echo $?` from Lesson 1? Here's why it matters so much.

GitHub runs your command, waits for it to finish, and looks at **one number**:

| Exit code | GitHub shows |
|---|---|
| `0` | ✅ green check: passed |
| anything else | ❌ red cross: failed |

That's the whole connection between docs-drift and GitHub. docs-drift doesn't need to "know" about GitHub to pass or fail a check. It just exits with the right number.

## Part C: Reading a workflow file

Workflow files live in `.github/workflows/` and are written in **YAML**, a settings format where **indentation (spaces) shows what belongs to what**.

Here is docs-drift's own CI, `.github/workflows/ci.yml`, shortened, with a note on each line:

```yaml
name: CI                         # the name shown on GitHub

on:                              # WHEN to run:
  push:                          #   whenever code is pushed...
    branches: [main]             #   ...to the main branch
  pull_request:                  #   and on every pull request

jobs:                            # WHAT to run:
  test:                          #   a job called "test"
    runs-on: ubuntu-latest       #   on a fresh Linux computer
    strategy:
      matrix:
        node: [20, 22, 24]       #   three times: once per Node.js version
    steps:                       #   the steps, in order:
      - uses: actions/checkout@v4          # 1. download the code
      - uses: actions/setup-node@v4        # 2. install Node.js
        with:
          node-version: ${{ matrix.node }} #    (version 20, 22, or 24)
      - run: npm test                      # 3. run the tests
```

The **matrix** is clever: one job description runs **three times in parallel**, once per Node version. If docs-drift works on Node 20 but breaks on 24, you find out immediately.

Two kinds of steps:
- **`uses:`** runs a ready-made Action someone else published (like `actions/checkout`, which downloads your code)
- **`run:`** runs a terminal command, exactly as you would type it

Look at this project's real results: https://github.com/Gutopro/docs-drift-checker/actions. Every green check is this file running.

## Part D: Making docs-drift an Action

An **Action** is a reusable package of steps that any project can use with one line. The file `action.yml` turns docs-drift into one. Any docs project can now write:

```yaml
- uses: Gutopro/docs-drift-checker@v0
```

That one line reads: "use the Action from the GitHub repo `Gutopro/docs-drift-checker`, version tag `v0`".

`action.yml` contains three parts:

1. **`inputs`**: the settings a user can pass in, such as which folders to scan, which checks to run, and optionally a Compact compiler version.
2. **"Install Compact toolchain"**: runs only if the user asked for a compiler version. It downloads the installer from a **fixed** release, not "whatever is newest". (Lesson 4: pin your tools.)
3. **"Run docs-drift"**: runs `node src/cli.js` with the user's settings and `--format github`.

### What `--format github` does

When docs-drift runs inside GitHub Actions, it prints extra lines in a special format, like:

```text
::error file=docs/index.md,line=3,title=docs-drift broken-relative-link::link target "./guides/nope.mdx#intro" does not exist
```

GitHub recognises lines starting with `::error` and turns them into **annotations**: a red note shown right on line 3 of that file in the pull request. The reviewer sees the problem exactly where it is, without opening any logs.

docs-drift also writes a summary table to a special file GitHub provides (its location is in `$GITHUB_STEP_SUMMARY`). GitHub shows that table on the run's summary page.

docs-drift detects it's running inside GitHub because GitHub sets `GITHUB_ACTIONS=true` on every runner.

## Part E: A security lesson every engineer should know

Look at this part of `action.yml`:

```yaml
- name: Run docs-drift
  shell: bash
  env:
    INPUT_PATHS: ${{ inputs.paths }}       # ← inputs go into "env" first...
  run: |
    node "$GITHUB_ACTION_PATH/src/cli.js" ... $INPUT_PATHS   # ← ...then are used here
```

Why not simply write `${{ inputs.paths }}` straight into the `run:` line?

Because GitHub pastes `${{ … }}` text into the command **before** the terminal reads it. If someone set the input to something like `docs; rm -rf /`, the pasted command would become `node cli.js docs; rm -rf /`. The `;` starts a **second command**, one that deletes files. That's called **script injection**.

Going through `env:` first makes the input arrive as **plain data** that the terminal never runs as a command.

> **Lesson:** never paste outside input directly into a command. This mistake is in a lot of real-world workflow files, and knowing about it marks you as careful.

## Part F: Two kinds of timing

`examples/midnight-docs-workflow.yml` shows how a docs team would use docs-drift. It has **two** triggers:

```yaml
on:
  pull_request:          # when someone proposes a change
  schedule:
    - cron: '0 6 * * 1'  # AND every Monday at 06:00 UTC
```

Why run on a schedule when nobody changed anything? **Lesson 1:** drift happens when *the world* changes, like a new npm release or a new compiler, not only when someone edits the docs. A weekly run catches that.

(`cron` is an old, compact way to write schedules. `0 6 * * 1` means minute 0, hour 6, any day of the month, any month, day-of-week 1, which is Monday.)

## Part G: Try it yourself

**Step 1. See what GitHub would see.** Pretend you're inside GitHub Actions by setting the variable yourself:

```bash
GITHUB_ACTIONS=true node src/cli.js test/fixtures/docs --check links
```

You'll see the normal output **plus** an `::error file=...` line: the annotation GitHub would draw.

**Step 2. See the summary table.** Point the summary file at a real file, run the tool, then read the file:

```bash
GITHUB_ACTIONS=true GITHUB_STEP_SUMMARY=~/summary.md node src/cli.js test/fixtures/docs --check links
cat ~/summary.md
rm ~/summary.md
```

That Markdown table is what appears on GitHub's run page.

**Step 3. Read the real thing.** Open https://github.com/Gutopro/docs-drift-checker/actions in your browser. Click the latest run. Find:
- the three `test` jobs (Node 20, 22, 24)
- the `action-smoke-test` job

**Step 4. Read `.github/workflows/ci.yml` in full.** The `action-smoke-test` job runs docs-drift on the fixtures, which contain a broken link on purpose, so docs-drift **should fail**. The job then checks it really did fail. Find the line that does that check. Why is "make sure the tool fails" a sensible test for a tool whose job is finding problems?

---

## What you learned

- **CI** automatically checks every change. **GitHub Actions** runs **workflows** on **runners**.
- GitHub decides pass or fail from the **exit code** alone.
- A workflow says **when** (`on:`) and **what** (`jobs:` → `steps:`).
- `action.yml` turns docs-drift into a reusable **Action**: one line to use it.
- `::error` lines become **annotations** on the exact line of a pull request.
- Never paste outside input directly into a command: use `env:` (script injection).
- Run on a **schedule** too, because drift comes from the outside world.

## Check your understanding

Answers: [answers.md](answers.md#lesson-6).

1. How does GitHub know whether docs-drift passed or failed?
2. What does `matrix: node: [20, 22, 24]` cause to happen?
3. What's the difference between a `uses:` step and a `run:` step?
4. Why is `${{ inputs.paths }}` put into `env:` instead of directly into `run:`?
5. Why does the example workflow also run every Monday, even if nobody changed the docs?
6. What does `::error file=docs/index.md,line=3::...` do on GitHub?

---

Next: [Lesson 7: Tests](07-tests.md)
