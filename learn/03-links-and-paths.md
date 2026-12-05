# Lesson 3: Links and file paths

[Back to course home](../LEARN.md) · Previous: [Lesson 2](02-packages-and-versions.md) · Next: [Lesson 4: Compilers and code samples](04-compilers-and-code-samples.md)

**By the end of this lesson you will be able to:**
- read any file path, including ones full of `../`
- work out by hand where a relative link points
- explain exactly why the link fixed in Midnight PR #1753 was broken
- say which links docs-drift checks, which it doesn't, and why

---

## Part A: Folders are like a building

Files live inside folders, and folders live inside other folders. Think of a **building**:

```text
docs/                         ← the building
├── guides/                   ← a floor
│   └── install.mdx           ← a room on that floor
└── compact/                  ← another floor
    ├── reference/            ← a wing on that floor
    │   └── ledger-adt.mdx    ← a room in that wing
    └── standard-library/     ← another wing
        └── README.md         ← a room in that wing
```

A **path** is the directions to a room, written with `/` between each step:

```text
docs/compact/reference/ledger-adt.mdx
```

That reads: "Go into `docs`, then into `compact`, then into `reference`, and the room is `ledger-adt.mdx`."

## Part B: Two kinds of directions

**Absolute directions** start from the street outside. They work from anywhere:

```text
/home/guto/midnight-docs/docs/compact/reference/ledger-adt.mdx
```

**Relative directions** start from **where you're standing now**. Two special symbols:

| Symbol | Means | In the building |
|---|---|---|
| `./` | this folder | "this wing" |
| `../` | one folder up | "step back out of this wing" |

So `../../` means "step out twice".

Links in docs are usually **relative**, starting from the folder of the page the link is written on.

### Work one out by hand

You're standing in `docs/compact/standard-library/` (you're reading `README.md`). The link says:

```text
../reference/ledger-adt.mdx
```

Follow it one step at a time:

| Step | Instruction | You are now in |
|---|---|---|
| start | (where the page is) | `docs/compact/standard-library/` |
| `../` | step out once | `docs/compact/` |
| `reference/` | go into reference | `docs/compact/reference/` |
| `ledger-adt.mdx` | the file | `docs/compact/reference/ledger-adt.mdx` ✅ exists |

## Part C: The real bug from PR #1753

Same starting point, `docs/compact/standard-library/`, but the link **used** to say:

```text
../../ledger-adt.mdx
```

| Step | Instruction | You are now in |
|---|---|---|
| start | | `docs/compact/standard-library/` |
| `../` | step out once | `docs/compact/` |
| `../` | step out again | `docs/` |
| `ledger-adt.mdx` | the file | `docs/ledger-adt.mdx` ❌ **doesn't exist** |

Broken. But here's the interesting part: **the person who wrote it didn't make a mistake.**

These pages aren't written in the Midnight docs repository. They're written in the **Compact compiler's** repository, where the folders are arranged differently:

```text
doc/                                ← in the compiler's repository
├── ledger-adt.mdx                  ← the file IS here
└── api/
    └── CompactStandardLibrary/
        └── README.md               ← the page is here
```

From `doc/api/CompactStandardLibrary/`, `../../` steps out twice to `doc/`, and `doc/ledger-adt.mdx` **exists**. So the link is correct *there*.

Then an automatic copying process (a **sync**) copies the pages into the Midnight docs, into a **different** folder layout. The link text stays the same, but the starting point moved, so it now points at nothing.

> It's like copying directions that say "two doors down from the bakery" into a different town. The directions didn't change; the town did.

So where do you fix it? Not by editing the two pages: the next copy overwrites them and the broken link comes straight back. The real cause is in the copying process, and that lives in the **Compact** repository, which the Compact team owns. (They are adding link rewriting to it in LFDT-Minokawa/compact#1006.)

That's why PR #1753 ended up as a **redirect**. A redirect is a rule on the website that says "anyone who asks for `/ledger-adt.mdx`, send them to `/compact/reference/ledger-adt`". It lives in the site's `vercel.json`, which the copy never touches, so it keeps working after every sync until the link is fixed at the source.

> **Lesson:** fix the cause, not just the symptom, and fix it **where it lives**. If the cause is in someone else's project, fix it there (or ask them to), and add a fix in your own project that the next copy can't undo.

## Part D: Which links docs-drift checks

Look at line 4 of the Lesson 1 fixture again:

```text
Route links like [this](/docs/anything) and [external](https://example.com) are not checked.
```

docs-drift checks only **one** kind of link, on purpose:

| Link looks like | Kind | Checked? | Why |
|---|---|---|---|
| `./guides/install.mdx` | relative link to a doc file | ✅ yes | we can check **exactly** whether the file exists |
| `/docs/anything` | a website **route** | ❌ no | it's a website address, not a file. Only building the site can check it, and the Docusaurus build already does that |
| `https://example.com` | external website | ❌ no | other people's websites go up and down. Checking them on every change gives false alarms |
| `#some-heading` | an **anchor** (a jump within the page) | ❌ no | (a good exercise to add later) |

> **The rule from Lesson 1 again:** check only what you can check *for certain*. Leave the rest to the tool that owns it.

### Why the Midnight team's checks missed this link

Midnight's docs already had link checking. So why did this one slip through?

Their checker only looks at **files a pull request changes**. Think about what happened:
- nobody edited `README.md` (the page *containing* the link)
- the file the link points to was moved by a different process

So the page with the link was never re-checked. docs-drift checks **every** file every time it runs, so it caught a broken link that nobody had "touched".

## Part E: How the code does it

Open `src/checks/links.js`. Here's what it does, in plain words:

1. Go through every line of every doc.
2. **Skip** lines inside code blocks (Lesson 1 taught why).
3. Blank out inline code, so examples like `` `[x](./ghost.md)` `` aren't mistaken for links.
4. Find everything shaped like `[text](target)`.
5. Skip targets that start with `http:`, `https:`, `mailto:`, `#`, or `/`.
6. Keep only targets ending in `.md` or `.mdx`.
7. Remove any `#anchor` from the end.
8. Work out the full path, starting from the page's folder, just like you did by hand in Part B.
9. Ask the disk: does that file exist? If not, record a finding.

Step 8 is a single line in the code:

```js
const resolved = path.resolve(path.dirname(doc.file), link.filePart);
```

- `path.dirname(doc.file)`: "which folder is this page in?" (where you're standing)
- `path.resolve(…, link.filePart)`: "now follow the directions from there"

## Part F: Try it yourself

**Step 1. Let the computer follow directions for you:**

```bash
node -e "const p = require('path'); console.log(p.join('docs/compact/standard-library', '../../ledger-adt.mdx'))"
```

It prints `docs/ledger-adt.mdx`, the broken destination you worked out by hand in Part C.

**Step 2. Now the fixed link:**

```bash
node -e "const p = require('path'); console.log(p.join('docs/compact/standard-library', '../reference/ledger-adt.mdx'))"
```

It prints `docs/compact/reference/ledger-adt.mdx`.

**Step 3. Check that the destinations really exist** (in your copy of the Midnight docs):

```bash
ls ~/midnight-docs/docs/ledger-adt.mdx
ls ~/midnight-docs/docs/compact/reference/ledger-adt.mdx
```

The first one says "No such file or directory". The second one prints its path. That's exactly what docs-drift does in step 9 of Part E.

**Step 4. Practise.** Work these out **on paper first**, then check with the command from Step 1:
- standing in `docs/guides/`, the link `../compact/index.mdx`
- standing in `docs/a/b/c/`, the link `../../x.md`
- standing in `docs/`, the link `./guides/../guides/install.mdx` (a trick question)

---

## What you learned

- A **path** gives directions to a file. `./` means this folder, and `../` means one folder up.
- **Relative** links start from the page's own folder.
- The #1753 link was correct where it was written, and broke when it was **copied** to a different layout.
- Editing a copied page is undone by the next copy. Fix the cause at its source, and protect readers in the meantime with something the copy can't overwrite (here, a redirect).
- docs-drift checks only links it can verify **exactly**: relative `.md`/`.mdx` file links.
- Checking **every** file catches links broken by a *moved target*, which per-change checking misses.

## Check your understanding

Answers: [answers.md](answers.md#lesson-3).

1. Standing in `docs/compact/standard-library/`, where does `../../ledger-adt.mdx` point? Show each step.
2. Why was that link correct in the Compact compiler's repository?
3. Why did PR #1753 end up adding a redirect instead of editing the two pages?
4. Why doesn't docs-drift check `https://` links on every change?
5. The Midnight team already checked links. Why didn't their check catch this one?

---

Next: [Lesson 4: Compilers and code samples](04-compilers-and-code-samples.md)
