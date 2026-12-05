# Answers to the check questions

[Back to course home](../LEARN.md)

Try each question yourself **before** reading the answer. If your answer is different but means the same thing, it's right. If you got one wrong, re-read the part of the lesson shown in brackets.

---

## Lesson 1

1. **Why can docs become wrong when nobody edits them?** Because the software they describe keeps changing (packages renamed, pages moved, compilers updated), while the docs stay the same. *(Part A)*
2. **Why wasn't `./guides/install.mdx` reported?** Because that file exists: `ls test/fixtures/docs/guides` shows `install.mdx`. Only links to missing files are problems. *(Part C)*
3. **Why is it correct to ignore the link on line 12?** It's inside a code block, so it's an *example* of a link written to teach readers, not a real link. Reporting it would be a false alarm. *(Part C)*
4. **What happened in Step 5?** The output said `No drift found.` and the exit code became `0`. Both links on line 3 now point at `install.mdx`, which exists, so there's nothing wrong. *(Part D)*
5. **Why ask authorities instead of guessing?** Guesses are sometimes wrong, and a checker that's sometimes wrong stops being trusted, so people ignore it. *(Part B)*

## Lesson 2

1. In `@midnight-ntwrk/ledger@3.0.6`: the scope is `@midnight-ntwrk`, the name is `ledger`, and the version is `3.0.6`. *(Part A, Part C)*
2. **`4.1.1` → `4.2.0`:** not breaking. Only MINOR changed, and MAJOR is above 0. docs-drift reports it as **info** (ℹ), which is hidden unless you use `--verbose`. *(Part B, Part D)*
3. **`0.21.0` → `0.22.0`:** breaking. Before 1.0, a MINOR change counts as breaking, because nothing is stable yet. So it's a **warning** (⚠). *(Part B)*
4. **Why is comparing versions as text a bug?** Text is compared letter by letter, so `'0.9.0' < '0.10.0'` gives `false` (the `9` beats the `1`). As numbers, 10 is bigger than 9. *(Part B, Part F Step 4)*
5. **Why a `renames` setting?** Both wallet-sdk scopes are still published at the same version, and neither is deprecated, so npm has no way to say which is correct. That's a human decision, so humans write it down. *(Part D)*
6. **Why at most 8 questions at once?** npm is a free public service. Flooding it is rude and can get you blocked. *(Part E)*
7. **`@site` vs `@midnight-ntwrk`:** npm has no packages at all in the `@site` scope, so it's probably a Docusaurus alias, not a missing package. `@midnight-ntwrk` has many packages, so a missing one there is a real problem. *(Part E2)*

## Lesson 3

1. From `docs/compact/standard-library/`: `../` goes to `docs/compact/`, a second `../` goes to `docs/`, then `ledger-adt.mdx` gives `docs/ledger-adt.mdx`, which **doesn't exist**. *(Part C)*
2. **Why was it correct in the compiler's repository?** There, the page sits in `doc/api/CompactStandardLibrary/`. Two steps up is `doc/`, and `doc/ledger-adt.mdx` exists. *(Part C)*
3. **Why a redirect?** The next automatic copy overwrites the pages, which would bring the broken link straight back. The copy itself belongs to the Compact repository. A redirect in `vercel.json` is never touched by the copy, so it keeps readers safe until the link is fixed at the source. *(Part C)*
4. **Why not check `https://` links on every change?** Other people's websites go up and down, and some block automatic checkers. That causes false alarms that have nothing to do with the change. *(Part D)*
5. **Why didn't the team's check catch it?** It only checks files a pull request changes. Nobody changed the page containing the link; its *target* moved. *(Part D)*

**Part F Step 4 practice answers:** `docs/compact/index.mdx` · `docs/a/x.md` · `docs/guides/install.mdx` (going into `guides`, out, and back in again cancels out).

## Lesson 4

1. **A compiler's two jobs:** check the code follows the language's rules, and translate it into something that can run. *(Part A)*
2. **`pragma language_version 0.29;`** compiles with **0.37.0**, which speaks language 0.29. *(Part B table)*
3. **Why not compile every block?** Most blocks are fragments that can't compile alone. Reporting them would bury the real problems under hundreds of false alarms. *(Part C)*
4. **Why were the 29 identical errors a clue?** 29 different examples all failing at exactly line 1, character 1 (the pragma) suggests **one shared cause**. It was the old compiler on the computer, not 29 separate mistakes in the docs. *(Part D)*
5. **`--skip-zk`** skips generating cryptographic keys, the slowest step. docs-drift only needs to know whether the code is valid, and the code is fully checked either way. *(Part E)*
6. **Why delete the temp folder in `finally`?** Code in `finally` runs even if something fails partway, so temporary files never get left behind. *(Part E)*
7. **Checking Python samples:** add a rule to `samples`: `{ "lang": "python", "command": "python3 -m py_compile {file}", "ext": ".py" }`, and add `"samples"` to `checks`. *(Part E2)*

## Lesson 5

1. **`scan.js`** finds doc files and splits each one into lines and code blocks. **`report.js`** turns findings into output for people (terminal) or for GitHub. *(Part B)*
2. **Why do checks use the "doc" shape?** The files are read once, which is faster, and the tricky Markdown rules live in one place, so every check gets them right automatically. *(Part C)*
3. **Adding a spelling check:** create one new file (for example `src/checks/spelling.js`) whose function returns `{ findings, notes, stats }`, and add one entry to `CHECKS` in `src/cli.js`. Nothing else changes. *(Part C)*
4. **Which settings win?** Options typed on the command line beat the `.docs-drift.json` file, which beats the built-in defaults. *(Part D)*
5. **Exit `1` vs `2`:** `1` means the tool worked and found problems in the docs; `2` means the tool itself couldn't run (for example, a bad option). Keeping them apart means a broken setting is never mistaken for broken docs. *(Part G Step 4)*
6. **Why is `docs/relnotes` in settings?** Whether a folder is "historical" is a judgement each project makes. The code holds rules that are always true; settings hold a project's decisions. *(Part E)*

## Lesson 6

1. **How does GitHub know pass or fail?** From the exit code: `0` is pass, anything else is fail. *(Part B)*
2. **`matrix: node: [20, 22, 24]`** runs the same job three times in parallel, once per Node.js version. *(Part C)*
3. **`uses:` vs `run:`:** `uses:` runs a ready-made Action someone published; `run:` runs a terminal command. *(Part C)*
4. **Why `env:`?** GitHub pastes `${{ … }}` into the command before the terminal reads it, so malicious input could become a second command (script injection). Through `env:`, it arrives as plain data. *(Part E)*
5. **Why also every Monday?** Drift comes from the outside world (new releases, new compilers), not only from edits. A schedule catches changes nobody made in this repository. *(Part F)*
6. **`::error file=…,line=3::…`** makes GitHub show an annotation on line 3 of that file in the pull request. *(Part D)*

## Lesson 7

1. **Three parts of a test:** set up, run, check (assert). *(Part A)*
2. **Why not the real npm?** It's slow, it fails without internet, and its answers change whenever someone publishes. A fake gives the same answers every time. *(Part D)*
3. **`fetchImpl = fetch`** means: use the real internet function `fetch` unless something else is passed in. Tests pass in the fake. *(Part D)*
4. **Why expect silence?** Not reporting false problems is as important as reporting real ones. Those rows check that traps (links in code, routes, and so on) stay quiet. *(Part C)*
5. **Was the failing test bad?** No, it was good. You changed something, and the test noticed immediately. That's exactly its job. *(Part E Step 3)*
6. **A regression** is something that used to work and broke again. *(Part B)*

## Lesson 8

1. **Fork vs branch:** a fork is your own copy of someone else's whole repository on GitHub. A branch is a separate line of work *inside* a repository. *(Parts A, B)*
2. **Why read the rules and search first?** To follow how the maintainers want contributions made, to avoid duplicating work, and because searching taught us the pages were copied from elsewhere. *(Part C, Steps 1–2)*
3. **Why only `vercel.json`?** The page edits would be lost at the next sync, and `apis.yml` isn't the sync that runs. The real sync is in the Compact repository, where that team is fixing the link. A redirect is the fix this repository can own, and it survives syncs. *(Part C, Steps 4–7)*
4. **The checks:** `vercel.json` still parses as valid JSON; no other redirect uses the source `/ledger-adt.mdx`; existing redirects already point at the same destination. *(Part C, Step 7)*
5. **Why an issue?** Adding a check to their CI is the maintainers' decision. An issue lets them agree before anyone builds it. *(Part D)*
6. No written answer. Say it out loud to someone, or record yourself. It gets easier each time.
