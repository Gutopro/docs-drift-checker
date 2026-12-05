# Lesson 4: Compilers and code samples

[Back to course home](../LEARN.md) · Previous: [Lesson 3](03-links-and-paths.md) · Next: [Lesson 5: How the tool is organized](05-how-the-tool-is-organized.md)

**By the end of this lesson you will be able to:**
- explain what a compiler does, and why its version matters
- compile a real Compact contract yourself, and read its errors
- explain why docs-drift compiles some code examples but not others
- tell the story of the "29 errors that weren't real"

---

## Part A: What is a compiler?

When you write code, a computer can't use it directly. A **compiler** is a program that does two jobs:

1. **Checks** your code follows the language's rules: no spelling mistakes in names, correct grammar, correct types of data.
2. **Translates** it into something the computer (or here, the blockchain) can run.

Think of a strict **editor at a publishing house**. You hand in your manuscript. If anything breaks the rules, it comes back with a note saying exactly where ("page 8, line 3: this word doesn't exist"). If it's all fine, they publish it.

**Compact** is Midnight's language for writing **smart contracts** (programs that run on a blockchain). Its compiler is run with the `compact compile` command.

## Part B: Why code examples in docs go stale

Docs are full of code examples. Readers copy them. If an example doesn't work, the reader is stuck, often on the very first page they ever read.

Code examples go stale because **the language changes**. New compiler versions add features, remove old ones, and change rules. An example written for last year's compiler can be rejected by this year's.

### The pragma: "this was written for version X"

Every Compact file starts with a line like this:

```compact
pragma language_version 0.28;
```

A **pragma** is a note to the compiler: "this code was written for Compact language version 0.28." The compiler checks it before anything else. If the compiler speaks a different language version, it stops straight away with a "mismatch" error.

Each compiler version speaks one language version. These were checked on 3 December 2026:

| Compiler version | Language version it speaks |
|---|---|
| 0.31.1 | 0.23 |
| 0.36.0 | 0.28 |
| 0.37.0 | 0.29 |

So, of the compilers in this table, a file that says `pragma language_version 0.28;` works **only** with 0.36.0. Watch what happens when you try other compilers in Part F.

## Part C: Which examples does docs-drift compile?

The Midnight docs contain about 500 Compact code blocks. Most are **fragments**: a single line, or one piece of a bigger contract, used to show one idea. Like this:

```compact
export ledger message: Opaque<"string">;
```

A fragment can't compile on its own, just as one sentence torn out of a book can't be published. If docs-drift tried, it would report hundreds of "errors" that aren't real problems. Remember the Lesson 1 rule: **knowing what NOT to report matters as much as what to report.**

So docs-drift compiles only **complete contracts**, and it recognises them by one clue:

> A block is a complete contract if it contains a `pragma language_version` line, because that's how every complete Compact file begins.

### Examples that are meant to fail

Some docs show code that **deliberately** doesn't work, to teach: "here's what the compiler rejects". The Midnight docs mark these blocks with an extra word after the language name:

````md
```compact nocompile
...code that is supposed to fail...
```
````

docs-drift skips any block marked `nocompile` (or `docs-drift-ignore`). The Midnight team already used `nocompile`, so docs-drift honours *their* word instead of inventing a new one.

> **Lesson:** adopt a project's existing habits. Don't make people learn new ones for your tool.

### Examples spread across several files

Some examples import another file, for example `import "schnorr.compact"`. The compiler can't find that file, because it isn't in the code block. That isn't the docs' fault; it's a limit of checking one block at a time. So docs-drift reports these as **info** (`compile-skipped`), not as errors.

## Part D: The story of the 29 errors that weren't real

This really happened while building docs-drift, and it's the most important lesson in this course.

The first time we ran the Compact check on the Midnight docs, it reported **29 errors**. It looked like the docs were badly broken. But almost every error said the same thing:

```text
line 1 char 1: language version 0.23.0 mismatch
```

Line 1, character 1 is the pragma line. Every one of them failed at the very first line. That's suspicious: 29 different examples, all failing in exactly the same place, points to **one shared cause**, not 29 separate bugs.

The cause: the compiler installed on **this computer** was old (0.31.1, which speaks language 0.23). The docs were written for 0.28. **The docs were fine. The checking environment was wrong.**

The fix was to tell docs-drift exactly which compiler version to use. The `compact` command lets you pick a version for one run with a `+`:

```bash
compact compile +0.36.0 ...
```

> **Lesson:** a check is only trustworthy if its tools are **pinned** (fixed to an exact version). Otherwise the result depends on whose computer runs it.

### Then we checked what the team already knew

With the right compiler, 9 real errors remained, plus 3 deliberate failures in one page that needed the `nocompile` marker.

Later, while preparing the pull request (Lesson 8), we found that the Midnight team **already had** their own sample checker, with a file called `known-failures.json`. 8 of the 9 "stale" examples were listed there on purpose, each with a written reason. For example: "this page still teaches the older ledger-8 software, and will be updated when the page moves to ledger 9".

So those examples weren't news to the team. **Before reporting a problem, check whether the people responsible already know about it.**

## Part E: How the code does it

Open `src/checks/compact.js`. In plain words:

1. **Is the compiler installed?** It runs `compact compile --version`. If that fails, it prints a note ("skipped: compact not found") and stops. It doesn't fail every sample.
2. **Find complete contracts**: code blocks whose language is `compact`, which contain a `pragma language_version` line and aren't marked `nocompile`.
3. **Make a temporary folder**, a scratch space that gets deleted afterwards.
4. For each contract:
   - write it to a file in the temporary folder
   - run `compact compile --skip-zk <file> <output folder>`
   - if the compiler complains, turn its message into a finding
5. **Delete the temporary folder**, *even if something went wrong* along the way. (The code uses `try … finally` for this: whatever happens in `try`, the `finally` part always runs.)

Two details worth knowing:

- **`--skip-zk`** skips the slowest part of compiling (generating the cryptographic keys a real deployment needs). We only want to know "is this code valid?", so the keys are unnecessary.
- **Making the error readable.** The compiler says:

  ```text
  Exception: 17.compact line 1 char 1:
    language version 0.23.0 mismatch
  ```

  `17.compact` is our temporary file name, which means nothing to a reader. So the function `summarizeCompilerError` rewrites it as:

  ```text
  line 1 char 1: language version 0.23.0 mismatch
  ```

  That gives the *where* and the *why*, and nothing that would confuse the reader.

## Part E2: Any language, the same idea

Compact isn't special. Python, JavaScript and Bash all have a tool that checks code without running it:

| Language | Checker | What it checks |
|---|---|---|
| JavaScript | `node --check file.mjs` | the code parses |
| Python | `python3 -m py_compile file.py` | the code parses |
| Bash | `bash -n file.sh` | the script parses |

So version 0.2.0 added a general **`samples`** check. You describe each language in the config, and docs-drift runs the same steps as for Compact: pick the blocks, write each to a temp file, run the checker, report what it says, delete the temp folder.

```json
{
  "checks": ["samples"],
  "samples": [
    { "lang": "python", "command": "python3 -m py_compile {file}", "ext": ".py" }
  ]
}
```

`{file}` is replaced with the temp file's path. `requires` does the job the pragma does for Compact: only blocks matching it are checked, which is how fragments are skipped.

Inside the code, the Compact check now **is** a samples rule with Midnight settings built in. Two copies of the same loop would drift apart over time; one shared copy can't.

One safety detail: the command runs **without a shell** (Node's `execFile`). A shell would treat characters like `;` as "start another command". Without one, nothing in a sample can become a command.

## Part F: Try it yourself

This course includes a tiny, complete Compact contract: `learn/examples/hello.compact`.

**Step 1. Read it:**

```bash
cat learn/examples/hello.compact
```

Notice the first line: `pragma language_version 0.28;`.

**Step 2. Compile it with the right compiler, 0.36.0:**

```bash
compact compile +0.36.0 --skip-zk learn/examples/hello.compact ~/hello-out
echo $?
```

No error message, and the exit code is `0`. Look at what it produced:

```bash
ls ~/hello-out
```

You'll see folders like `contract` and `zkir`: the translated output.

**Step 3. Compile the same file with an older compiler** (your default, 0.31.1):

```bash
compact compile --skip-zk learn/examples/hello.compact ~/hello-out-old
```

You'll see:

```text
Exception: hello.compact line 1 char 1:
  language version 0.23.0 mismatch
```

**Step 4. And with a newer one, 0.37.0:**

```bash
compact compile +0.37.0 --skip-zk learn/examples/hello.compact ~/hello-out-new
```

```text
Exception: hello.compact line 1 char 1:
  language version 0.29.0 mismatch
```

**Same file, three compilers, three results.** That's why pinning matters.

**Step 5. Make a real mistake.** Create a copy with a typo (`mesage` instead of `message`):

```bash
sed 's/message = /mesage = /' learn/examples/hello.compact > ~/typo.compact
compact compile +0.36.0 --skip-zk ~/typo.compact ~/typo-out
echo $?
```

```text
Exception: typo.compact line 8 char 3:
  unbound identifier mesage
```

"Unbound identifier" means "I don't know anything called `mesage`". The exit code isn't `0`, so something went wrong. Line 8, character 3 is exactly where the typo is.

**Step 6. Clean up:**

```bash
rm -rf ~/hello-out ~/hello-out-old ~/hello-out-new ~/typo.compact ~/typo-out
```

---

## What you learned

- A **compiler** checks code against the language's rules, then translates it.
- The **pragma** says which language version the code was written for. Each compiler speaks one version.
- docs-drift compiles only **complete** contracts (those with a pragma), and skips `nocompile` blocks.
- Many identical errors in the same place usually means **one shared cause**, often the environment.
- **Pin your tools**, or your results depend on whose computer runs the check.
- Before reporting a problem, **check whether the team already knows**.
- The **`samples`** check applies the same idea to any language with a command-line checker.

## Check your understanding

Answers: [answers.md](answers.md#lesson-4).

1. In your own words, what are the two jobs of a compiler?
2. A file says `pragma language_version 0.29;`. Which compiler version from the table can compile it?
3. Why doesn't docs-drift try to compile every Compact code block?
4. 29 errors all said "line 1 char 1: language version mismatch". Why was that a clue that the docs probably weren't the problem?
5. What does `--skip-zk` do, and why is it safe for docs-drift to use it?
6. Why does the temporary folder get deleted inside `finally`?
7. How would you make docs-drift check the Python samples in a project's docs?

---

Next: [Lesson 5: How the tool is organized](05-how-the-tool-is-organized.md)
