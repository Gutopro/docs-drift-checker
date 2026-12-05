# Lesson 2: Packages, npm, and version numbers

[Back to course home](../LEARN.md) · Previous: [Lesson 1](01-what-is-docs-drift.md) · Next: [Lesson 3: Links and file paths](03-links-and-paths.md)

**By the end of this lesson you will be able to:**
- explain what a package, npm, a scope, and a version are
- read a version number and say whether an upgrade could break your code
- ask npm questions yourself, the same way docs-drift does
- name the six package problems docs-drift reports

---

## Part A: What is a package?

Programmers almost never write everything from scratch. If someone has already written good code for, say, connecting to a Midnight wallet, you reuse theirs.

A **package** is a bundle of code someone published so others can reuse it. Think of it like a **cookbook in a public library**: anyone can borrow it and use its recipes.

**npm** is that public library for JavaScript. It has millions of packages. "npm" is also the name of the command you type to get one:

```bash
npm install @midnight-ntwrk/compact-runtime
```

That says: "Go to the npm library, find the package called `@midnight-ntwrk/compact-runtime`, and put a copy in my project."

### Package names and scopes

Look at the name `@midnight-ntwrk/compact-runtime`. It has two parts:

| Part | Name | Meaning |
|---|---|---|
| `@midnight-ntwrk/` | the **scope** | which organisation it belongs to, like a surname |
| `compact-runtime` | the **name** | which package, like a first name |

A scope groups all of one organisation's packages, so nobody else can publish under it. Midnight's docs use **two** scopes:

- `@midnight-ntwrk/` (with a hyphen): the older one, used by most Midnight packages
- `@midnightntwrk/` (no hyphen): newer, used by the wallet SDK

That one tiny hyphen is a real source of drift. You'll see why in Part D.

## Part B: Version numbers

Packages change over time. Every published release gets a **version number**, like a book's edition.

Most packages follow a convention called **semantic versioning**, or **semver** for short. A version has three numbers:

```text
   5 . 0 . 1
   │   │   │
   │   │   └── PATCH: a small fix. Nothing you use changes.
   │   └────── MINOR: something new was added. Old things still work.
   └────────── MAJOR: something changed in a way that can BREAK your code.
```

So when the docs say "use version **4**.1.1" and the newest is **5**.0.1, the first number changed. That means code written for 4.x might not work with 5.x. That's a **breaking** change, and it matters for the docs.

**Two special rules:**

1. **Versions starting with `0.` are "not stable yet".** In `0.21.0` → `0.22.0`, the *middle* number changing is treated as breaking, because before 1.0 anything can change.
2. **A dash means a test release (a "prerelease").** `2.0.0-rc.1` means "release candidate 1": a preview that comes *before* the real `2.0.0`.

### A trap that catches real programmers

Which is bigger, `0.9.0` or `0.10.0`?

As versions, `0.10.0` is bigger: ten is more than nine. But if a program compares them **as text**, it looks at them letter by letter, the way a dictionary does. It reaches `9` vs `1`, decides `9` comes later, and gets it **wrong**.

That's why docs-drift has a file, `src/semver.js`, that splits versions into **numbers** and compares those. You'll test this yourself in Part F.

## Part C: Pins, deprecations, and tags

Three more words you need:

- **Pin**: when docs name an exact version, like `npm install @midnight-ntwrk/wallet@4.0.0`. The `@4.0.0` "pins" it. Pins are useful because everyone gets the same version, but they go stale.
- **Deprecated**: the authors have marked a package or version "don't use this any more". npm stores a message explaining why, like "moved to a new name".
- **dist-tag**: a label pointing at a version. The most important one is **`latest`**: the version you get if you don't ask for a specific one.

## Part D: The six problems docs-drift reports

| Rule | Severity | In plain words | Example |
|---|---|---|---|
| `package-not-found` | error ✖ | No package with this name exists | a typo, or a name that was never published |
| `version-not-found` | error ✖ | The package exists, but not this version | the docs say `4.0.0-rc.1`, which was never published |
| `package-deprecated` | warning ⚠ | The authors say don't use it | npm shows a "deprecated" message |
| `version-deprecated` | warning ⚠ | This one version is marked bad | e.g. a version with a security problem |
| `package-renamed` | warning ⚠ | It moved to a new name | `@midnight-ntwrk/wallet-sdk-…` → `@midnightntwrk/wallet-sdk-…` |
| `version-behind` | warning ⚠ or info ℹ | A newer version exists | ⚠ if the newer one is a *breaking* change; ℹ if not |

Why are some errors and some only warnings? An **error** means the docs are definitely broken: a reader *cannot* install that thing. A **warning** means "probably needs attention, but a human should decide". Lesson 5 explains how severity works in the code.

### A real story: the hyphen

In 2026, the Midnight wallet SDK started publishing under `@midnightntwrk/` (no hyphen) as well as the old `@midnight-ntwrk/`. Some docs still used the old name. You fixed one case by hand in midnight-docs PR #1239.

While building docs-drift, we expected npm to mark the old name "deprecated". It didn't. **Both names are still published, at the same version.** npm genuinely can't tell you which one is "right": that's a decision people made.

So docs-drift has a setting called `renames`, where a team *writes down* their decision:

```json
{ "renames": { "@midnight-ntwrk/wallet-sdk-": "@midnightntwrk/wallet-sdk-" } }
```

> **Lesson:** when the data can't decide something, don't make the program guess. Let people write their decision down in a setting.

## Part E: How the tool asks npm

npm has a **registry**: a server that stores every package and answers questions about it. You can ask it questions over the internet, just as your browser asks a website for a page.

docs-drift does this for each package it finds:

1. **Find package names in the docs.** It searches every line for text shaped like `@scope/something`, optionally followed by `@version`. By default any scope counts (the setting `"packageScopes": ["*"]`); a project can limit it to its own, like `["@midnight-ntwrk", "@midnightntwrk"]`. (It uses a "pattern"; programmers call these *regular expressions*. You don't need to read them yet.)
2. **Ask npm once per package.** It visits an address like `https://registry.npmjs.org/@midnight-ntwrk%2fcompact-runtime`. (The `%2f` is how you write `/` inside a web address.)
3. **Read the answer.** npm replies with **JSON**, a common text format for data. It lists every version, the `latest` tag, and any deprecation messages.
4. **Compare** what the docs say with what npm says, using the six rules above.

Two polite habits:
- It asks about each package **once**, even if the docs mention it 600 times.
- It asks **at most 8 questions at the same time**. npm is a free public service, and flooding it with requests is rude and can get you blocked.

## Part E2: Two traps when checking *every* project

Version 0.2.0 made docs-drift work on any project, not just Midnight's. That raised two new problems, and each has a lesson.

**Trap 1: packages without a scope.** `express` and `react` are real packages, but they're also ordinary-looking words. If the tool searched every sentence for package names, "React to the change" would become a package. So unscoped names are only trusted where nothing *but* a package can appear: right after an install command (`npm install express`, `yarn add react`), inside a code block or inline code.

Even then, one command was left out: `npx`. It takes a *command* name, and that isn't always the package name. `npx tsc` runs TypeScript, but `tsc` on npm is an unrelated, deprecated package. Checking it would be a false alarm.

**Trap 2: things that look like packages but aren't.** The first run of "check every scope" on Midnight's docs gave **52 errors**. 44 of them were `@site/src/...`. That isn't a package: it's Docusaurus's shortcut (an **alias**) for "this website's own `src` folder". It looks exactly like `@scope/name`.

The tempting fix is a list of known aliases. But every project invents its own (`@site`, `@src`, `@components`...), so the list would never be finished. Instead, docs-drift asks the authority one more question. When a package isn't found, it asks npm: "does this *scope* have any packages at all?"

| Scope | Packages on npm | Meaning |
|---|---|---|
| `@midnight-ntwrk` | 83 | a real scope: a missing package here is an **error** |
| `@site` | 0 | not an npm scope: probably an alias, so **info** |

After that change, the same docs gave **4 errors, all real**.

One exception: if *you* list a scope in `packageScopes`, the tool trusts you. A missing package there is always an error, so a typo in your own package name still fails the build.

> **Lesson:** when a new kind of false alarm appears, look for one more question the authority can answer, instead of a list you'll have to maintain forever.

## Part F: Try it yourself

**Step 1. Ask npm about a package, the human way:**

```bash
npm view @midnight-ntwrk/compact-runtime version
npm view @midnight-ntwrk/compact-runtime dist-tags
```

The first prints the newest version. The second prints the tags. At the time of writing, `latest` was `0.22.0` and `rc` was `0.22.0-rc.0`. Yours may be newer, which is exactly the point of this course: the world moves.

**Step 2. Ask about a package that doesn't exist:**

```bash
npm view @midnight-ntwrk/no-such-package-xyz version
```

You'll see an error containing `E404`. **404** is the web's code for "not found". docs-drift turns this into the `package-not-found` rule.

**Step 3. Ask npm the way the program does.** `curl` fetches a web address and prints the reply:

```bash
curl -s -H 'Accept: application/vnd.npm.install-v1+json' https://registry.npmjs.org/@midnight-ntwrk%2fcompact-runtime | head -c 250
```

You'll see the start of the JSON reply:

```text
{"name":"@midnight-ntwrk/compact-runtime","dist-tags":{"latest":"0.22.0","rc":"0.22.0-rc.0"},"versions":{"0.6.12":{...
```

The `Accept:` part asks npm for the **short version** of its answer, the same one `npm install` uses. It's much smaller than the full one, because it leaves out each package's README.

**Step 4. See the version trap with your own eyes:**

```bash
node -e "console.log('0.9.0' < '0.10.0')"
```

It prints `false`. As text, `'0.9.0'` is **not** less than `'0.10.0'`, which is wrong for versions. Now the correct way, using docs-drift's own code:

```bash
node --input-type=module -e "import {compareVersions} from './src/semver.js'; console.log(compareVersions('0.9.0', '0.10.0'))"
```

It prints `-1`, which means "the first is smaller". Correct.

**Step 5. Is it a breaking change?**

```bash
node --input-type=module -e "import {isBreakingBehind} from './src/semver.js'; console.log(isBreakingBehind('4.1.1', '5.0.1'), isBreakingBehind('4.1.0', '4.2.0'))"
```

It prints `true false`. Can you say why, using Part B?

**Step 6. Read the code.** Open `src/semver.js`. It's about 60 lines. Find the comment at the top; it explains everything you just learned. Then find the function `isBreakingBehind` and read its four lines slowly.

---

## What you learned

- A **package** is reusable code. **npm** is the public library that stores packages.
- A **scope** (`@midnight-ntwrk/`) is like a surname for an organisation's packages.
- **Semver** is `MAJOR.MINOR.PATCH`. A MAJOR change, or a MINOR change before 1.0, can break code.
- Versions must be compared as **numbers**, never as text.
- docs-drift asks npm about each package **once**, and **politely** (at most 8 at a time).
- When npm can't know the answer (like which scope is correct), people write their decision in a **setting**.
- Unscoped names are only trusted inside **install commands**, and a scope with **no packages on npm** is probably an alias, not a missing package.

## Check your understanding

Answers: [answers.md](answers.md#lesson-2).

1. In `@midnight-ntwrk/ledger@3.0.6`, which part is the scope, which is the name, and which is the version?
2. The docs pin `4.1.1` and the newest is `4.2.0`. Breaking or not? Which severity would docs-drift give it?
3. The docs pin `0.21.0` and the newest is `0.22.0`. Breaking or not? Why is this different from question 2?
4. Why is comparing versions as text a bug? Give the example from this lesson.
5. Why does docs-drift have a `renames` setting instead of asking npm which name is correct?
6. Why does the tool ask npm at most 8 questions at the same time?
7. Why does docs-drift report `@site/src/components/Tiles` as info, but `@midnight-ntwrk/not-real` as an error?

---

Next: [Lesson 3: Links and file paths](03-links-and-paths.md)
