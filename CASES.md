# Casebook: what docs-drift learned from real docs

docs-drift learns from experience. Every time it runs on a real project, each finding is checked by hand. Then the tool improves:

1. **If the tool was wrong** (a false alarm), find the authority that could have told it, and make the tool ask.
2. **If the tool was right, but a person still had to investigate** to know the fix, automate that investigation.
3. **Lock the lesson in** with a test that replays the case, so it can never be unlearned.
4. **Write the case here.**

Newest first.

---

## Atum examples: stale Node.js floor (2026-12-08) → `runtimes` check

**Scanned:** [Atum-Labs/examples](https://github.com/Atum-Labs/examples) (9 files), the payment SDK examples that Atum calls its "source of truth" during early access.

**Found by hand, not by the tool:** the existing checks found nothing. Reading the setup sections did: the root README says "**Node.js 22+** is the floor; CI covers 22 and 24" (with a CVE-fixed patch level), while `AGENTS.md`, `docs/settlement-proof.md` and all five app READMEs still say "Node.js 20+". CI (`.github/workflows/ci.yml`) only tests 22 and 24, and no `package.json` has an `engines` field, so nothing stops a reader on Node 20. The SDK quickstart on docs.atum.xyz also says 20+ (outside the repo, so the tool can't see it).

**Learned:**
- New `runtimes` check: read "Node.js 20+", "Node 18 or later", "Node.js >= 16" claims from prose and compare them with the CI matrix and `engines.node`. Also flag docs that disagree with each other. `.nvmrc` is ignored (it pins a *preferred* version, not a minimum), and CI counts as its lowest version across all workflows (a release job on 22 doesn't overrule a test matrix starting at 18).
- **The first version was wrong 53 times** on the earlier trial repos: 39 warnings on Midnight, 14 on MetaMask, 2 on Stellar. On a docs *site*, CI and `engines` describe building the website (MetaMask builds on Node 24), while the pages describe the product (its React Native SDK needs 22.11+). Now, when the repo is a docs site (`docusaurus.config.*`, `docs.json`, `mint.json`, `mkdocs.yml`…), only its own README/CONTRIBUTING/AGENTS files are compared. Result: 0 warnings on Midnight, MetaMask and Stellar; still 7 on Atum, 1 on AnchorKit (CONTRIBUTING says v18+, CI tests only 20), 2 on NEAR's README (20.17+, its script workflow runs 22).
- The message says "nothing tests or allows Node below N", not "the floor is N": a doc claiming 20+ may still work on 20. What's certain is that nobody checks.

**Tests:** `test/runtimes.test.js` replays the Atum layout and the docs-site case.
**Reported:** [Atum-Labs/examples#49](https://github.com/Atum-Labs/examples/issues/49).

---

## AnchorKit (2026-12-08) → v0.4.0

**Scanned:** a stale fork (65 files) and the original, Haroldwonder/AnchorKit (80 files).

**Found:** 19 broken links in the fork, 4 in the original. All real. A February "clean up documentation" commit deleted about 30 pages and left the links to them; later, pages moved into `docs/` kept links written for their old folder. In the original, 3 links pointed at pages removed on purpose (they documented features that don't exist), and 1 pointed at a tutorial that an issue was closed for, but that was never added.

**The tool was right, but every fix needed manual work:** running `git log` to learn whether each target was deleted (and why), moved (and where), or never existed, and whether the *linking page* had moved. Two near-matches (`ui/QUICK_START.md`, `ERROR_IMPLEMENTATION_GUIDE.md`) turned out to be different pages, so guessing by file name would have made wrong links.

**Learned:**
- A broken link now explains itself from git history: *deleted in abc (date): "commit message"*, *moved to X: link to Y instead*, or *never existed here*. It follows a move followed by a deletion. (`src/history.js`)
- If the page containing the link was moved, the tool works out what the link meant from the old folder and gives the fix. It only blames the move if the link worked before it. On Midnight's docs, where the link never worked here, it says so instead.
- "Never existed" mentions a page copied from another repository as a possible cause (the Midnight #1753 lesson).
- It never suggests a fix by guessing from similar file names. Only git's own move records count.
- Links to any file (`.txt`, `.png`, `.tsx`) are checked, not just `.md`. Links ending in `/` or without an extension are routes on docs sites and are skipped: a first version checked folders and raised 7 false alarms on Midnight and MetaMask, which this rule removed.
- In a shallow clone (no history), it doesn't claim "never existed", because it can't know.

**Tests:** `test/history.test.js` replays the case in a throwaway git repository.
**Reported:** a PR to Haroldwonder/AnchorKit for the 3 removed pages; a question on issue #1539 about the missing tutorial.

---

## Warning noise on Stellar and MetaMask (2026-12-07) → v0.3.0

**Found:** 55 warnings, of which only 16 were real. MetaMask's "Migrate from SDK" guide alone named the deprecated `@metamask/sdk` 32 times, on purpose.

**Learned:** a deprecated or outdated package is a problem when the docs tell readers to install or import it, not when they talk about it. Warnings now apply only in code blocks and install commands. Migration pages, lines that already discuss the change, and names in sentences become info, with the reason given. Authors can mark intentional exceptions with `docs-drift-ignore-next-line`. Result: 19 warnings, 15 of them real, and every real problem still flagged.

**Tests:** `test/noise.test.js`

---

## Stellar, MetaMask and NEAR (2026-12-07) → v0.2.1

**Found:** two fresh deprecations nobody had reported: the Stellar TypeScript Wallet SDK (deprecated 3 days before), and `react-native-quick-crypto` 0.7.x in MetaMask's React Native guide (deprecated 2 days before, over a high-severity security advisory). Also renamed and deprecated packages in MetaMask's Sui and Dynamic guides. Reported as [stellar-docs#3272](https://github.com/stellar/stellar-docs/issues/3272), [metamask-docs#3091](https://github.com/MetaMask/metamask-docs/issues/3091), [metamask-docs#3092](https://github.com/MetaMask/metamask-docs/issues/3092).

**The tool was wrong 102 times.** Each false alarm had an authority that could have answered:

| False alarm | Authority asked now |
|---|---|
| `@11`, `@0.7.x` read as exact versions | the version text: only `x.y.z` is a pin |
| a package published on JSR, not npm | jsr.io |
| `@typescript-eslint/no-shadow`, an ESLint rule | npm: does `@scope/eslint-plugin` exist? |
| 82 links to pages generated at build time | git: is the missing file ignored? |

A first fix asked npm's search once per package and got rate-limited, so lookups are now cached per scope and retried on HTTP 429.

**Tests:** `test/packages.test.js`, `test/links-and-compact.test.js`

---

## Path aliases on Midnight's docs (2026-12-05) → v0.2.0

**Found:** when the tool started checking every npm scope, Midnight's docs went from 2 errors to 52. 44 were `@site/src/...`, Docusaurus's shortcut to the site's own folders.

**Learned:** before calling a package missing, ask npm whether its scope has any packages at all. `@site` has none, so it's an alias, not a missing package. A scope you list yourself is trusted, so typos in your own package names stay errors.

**Tests:** `test/packages.test.js`

---

## Midnight docs (2026-12-03) → v0.1.0

**Found:** links broken when pages are copied in from the Compact repository into a different folder layout. The site's own link check only re-checks changed files, so links broken by a moved *target* were never caught. Fixed in [midnight-docs#1753](https://github.com/midnightntwrk/midnight-docs/pull/1753): a redirect from `/ledger-adt.mdx` to `/compact/reference/ledger-adt`, merged on 2026-12-08 and checked working on the live site on 2026-12-09.

**Learned:** check every file on every run, not only the files a change touched. Also, fix the cause where it lives: the first fix edited pages that the next sync would overwrite, and the maintainer pointed to a redirect instead.
