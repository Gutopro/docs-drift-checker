# Lesson 1: What docs drift is, and what the tool reads

[Back to course home](../LEARN.md) · Next: [Lesson 2: Packages, npm, and version numbers](02-packages-and-versions.md)

**By the end of this lesson you will be able to:**
- explain what docs drift is, in one sentence
- read a Markdown file the way a program reads it
- run docs-drift and read every part of its output

---

## Part A: The problem, through a story

Imagine a printed **city map** from last year. On the day it was printed, every street on it was correct.

Since then:
- a street was **renamed**
- a shop **moved** to a new address
- a bridge was **rebuilt**, and now has different rules

Nobody touched the map, yet the map is now **wrong**. The map didn't change. **The world changed around it.**

Documentation works exactly the same way. When someone writes "install `@midnight-ntwrk/wallet-sdk` version 1.2.0", that sentence is true on the day they write it. Then the software keeps moving:

| On the map | In the docs | Lesson |
|---|---|---|
| A street is renamed | A package moves to a new name | 2 |
| A shop moves | A page moves to a new folder, so links to it break | 3 |
| A bridge is rebuilt | A new compiler is released, so old code examples stop working | 4 |

This slow, silent going-wrong is called **drift**.

The important word is **silent**. Nobody gets an error message. A reader follows the docs, it doesn't work, and they're stuck. Often they think *they* did something wrong.

> **The key idea:** a person can't re-read 3,600 pages every week to check them. A program can. docs-drift is a program that re-checks the "map" against the real world.

## Part B: Where does the "real world" live?

To check a map, you have to compare it to something you trust: you walk down the actual street. For each kind of drift, docs-drift asks **whoever actually knows the answer**:

| Question | Who knows the answer | Lesson |
|---|---|---|
| "Does this package still exist? What's its newest version?" | **npm**, the public library of packages | 2 |
| "Does the page this link points to still exist?" | **the hard disk**: is the file there? | 3 |
| "Does this code example still work?" | **the compiler**: we ask it to check the code | 4 |

This is the most important design rule in the whole project:

> **Never guess. Always ask the authority.**

If the tool guessed, it would sometimes be wrong. A checker that is sometimes wrong gets ignored, and then it's useless.

## Part C: What the program actually reads

Docs are written in **Markdown**: plain text where a few symbols mean something.

| You type | It shows up as |
|---|---|
| `# My title` | a big heading |
| `[install guide](./guides/install.mdx)` | a **link**. The words in `[ ]` are what you see; the address in `( )` is where it goes |
| `` `npm install` `` | **inline code**: a short bit of code inside a sentence |
| three backticks, some lines of code, three backticks | a **code block**: a box of code |

A `.md` file is Markdown. A `.mdx` file is Markdown that can also contain website components. The Midnight docs use both.

Here is a real file from this project: `test/fixtures/docs/index.md`. A **fixture** is a small fake file made on purpose for testing. We put problems in it deliberately, so we know what the tool *should* find.

```text
 1  # Fixture docs
 2
 3  See the [install guide](./guides/install.mdx) and the [missing page](./guides/nope.mdx#intro).
 4  Route links like [this](/docs/anything) and [external](https://example.com) are not checked.
 5  Inline code is ignored too: `[not a link](./ghost.md)`.
 6
 7  ```bash
 8  npm install @acme/widget@1.0.0
 9  ```
10
11  ```md
12  [inside a code block](./also-ghost.md)
13  ```
```

When you open this in a docs website, you see a nice page. **A program sees only 13 lines of text.** It has no idea what anything means until it works it out. So it asks itself:

1. **Which lines are inside a code block?** Lines 7 to 9 and 11 to 13. (It knows because of the three backticks.)
2. **Where are the links?** Line 3 has two. Line 4 has two more.
3. **Which things *look* like links but aren't?**
   - Line 5: the "link" is inside inline code. It's an *example* of how to write a link, written to teach readers.
   - Line 12: same thing, inside a code block.

   Both must be skipped. If the tool reported them, it would be wrong.

That third question is the hardest part of building any docs checker:

> **Knowing what NOT to report is as important as knowing what to report.**

You'll see this idea in every single lesson.

## Part D: Try it yourself

Type these yourself; don't copy and paste.

**Step 1.** Go into the project folder:

```bash
cd ~/docs-drift-checker
```

**Step 2.** Show the fixture file on screen:

```bash
cat test/fixtures/docs/index.md
```

`cat` prints a file's contents. Compare what you see with the 13 lines above.

**Step 3.** Run docs-drift on the test folder:

```bash
node src/cli.js test/fixtures/docs
```

What each part means:
- `node` is the program that runs JavaScript code.
- `src/cli.js` is docs-drift's **front door**, the file where it starts. ("CLI" means command-line interface: a program you use by typing.)
- `test/fixtures/docs` is the folder we're asking it to check.

**You should see:**

```text
✖ [links/broken-relative-link] link target "./guides/nope.mdx#intro" does not exist
    test/fixtures/docs/index.md:3

Scanned 2 files. 1 errors, 0 warnings.
```

Read it piece by piece, the way you'd read a sentence:

| Part | Meaning |
|---|---|
| `✖` | this is an **error** (a `⚠` would be a warning) |
| `links` | **which check** found it: the links check |
| `broken-relative-link` | **which rule** was broken |
| `"./guides/nope.mdx#intro" does not exist` | **what's wrong**, in plain words |
| `test/fixtures/docs/index.md:3` | **where**: this file, line 3 |
| `Scanned 2 files` | how much it looked at (the fixture folder has 2 files) |

**Step 4.** Every program, when it finishes, hands back a number called its **exit code**. Check it straight after running the tool:

```bash
echo $?
```

You'll see `1`.

> **0 means "everything is fine". Anything else means "something is wrong".**

Remember this. In Lesson 6 you'll see that the whole of GitHub's automatic checking is built on this one number.

**Step 5: an experiment.** Open the fixture in a text editor:

```bash
nano test/fixtures/docs/index.md
```

On line 3, change `nope.mdx` to `install.mdx`. Save (`Ctrl+O`, then `Enter`) and exit (`Ctrl+X`). Run the tool again, then check the exit code:

```bash
node src/cli.js test/fixtures/docs
echo $?
```

What changed? Write down what you see.

**Step 6: put it back.** The tests in Lesson 7 rely on this file being exactly as it was. Undo your change with Git (Lesson 8 explains this command):

```bash
git checkout test/fixtures/docs/index.md
```

---

## What you learned

- **Drift** is docs becoming wrong because the world changed, not because anyone edited them.
- docs-drift checks docs against **authorities**: npm, the hard disk, the compiler. It never guesses.
- To a program, a doc is **just lines of text**. It must work out where the links and code blocks are.
- Not reporting false problems is as important as reporting real ones.
- Programs end with an **exit code**: `0` means fine, anything else means a problem.

## Check your understanding

Write your answers down before you look at [the answers](answers.md#lesson-1).

1. In one sentence: why can docs become wrong **even when nobody edits them**?
2. Line 3 of the fixture has **two** links, but the tool reported only **one**. Why didn't it complain about `./guides/install.mdx`? (Hint: run `ls test/fixtures/docs/guides`.)
3. Line 12 contains `[inside a code block](./also-ghost.md)`, and `also-ghost.md` doesn't exist either. Why is it **correct** that the tool stayed quiet?
4. In Step 5, what happened to the output and to the exit code? Why?
5. Why does docs-drift ask npm, the disk, and the compiler instead of just guessing?

---

Next: [Lesson 2: Packages, npm, and version numbers](02-packages-and-versions.md)
