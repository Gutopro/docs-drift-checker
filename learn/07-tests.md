# Lesson 7: Tests

[Back to course home](../LEARN.md) · Previous: [Lesson 6](06-automation-ci.md) · Next: [Lesson 8: Working with an open source team](08-working-with-open-source.md)

**By the end of this lesson you will be able to:**
- explain what a test is and why every serious project has them
- read and run this project's tests
- explain what a "fake" is and why the tests use a fake npm
- break a test on purpose, and fix it again

---

## Part A: What is a test?

A **test** is a small program that checks another program behaves correctly.

Think of a **driving test**. The examiner doesn't trust that you can drive; they set up specific situations (a roundabout, a parking space) and check exactly what you do. A software test does the same: set up a situation, run the code, check the result.

Every test has three parts:

```js
test('versions are compared as numbers', () => {
  // 1. SET UP:   two versions (here they're written straight into the check)
  // 2. RUN:      compareVersions('0.9.0', '0.10.0')
  // 3. CHECK:    the answer must be -1 ("the first is smaller")
  assert.equal(compareVersions('0.9.0', '0.10.0'), -1);
});
```

The line starting with `assert` is an **assertion**: a statement that must be true. If it's false, the test fails and tells you so.

## Part B: Why bother?

1. **Proof.** "It works" is a claim. "It passes 15 tests" is evidence. Recruiters and maintainers read tests to judge whether code can be trusted.
2. **Safety when changing things.** Later, you'll change the code. Tests tell you immediately if you broke something that used to work. Something that worked and broke again is called a **regression**.
3. **Documentation.** A test shows exactly how a function is meant to be used, with real inputs and outputs.

## Part C: This project's tests

They live in `test/` and run with Node's built-in test tool, `node --test`. There's nothing to install.

| File | Tests | What it proves |
|---|---|---|
| `test/scan.test.js` | 5 | code blocks are found correctly (including the tricky 4-backtick case), and folders are walked correctly |
| `test/packages.test.js` | 5 | package names are found in all three shapes, all six rules fire correctly, and versions compare correctly |
| `test/links-and-compact.test.js` | 5 | only the real broken link is reported, links inside inline code are ignored, `nocompile` blocks are skipped, compiler errors are summarised, and GitHub messages are formatted safely |

### Fixtures: a fake docs site with planted problems

`test/fixtures/docs/` is a tiny fake docs site (you met it in Lesson 1). Every problem in it was **planted deliberately**, and so was every **trap**:

| Planted in the fixture | The test expects |
|---|---|
| a link to `nope.mdx` (missing) | ✖ reported |
| a link to `install.mdx` (exists) | silence |
| a link inside a code block | silence |
| a link inside inline code | silence |
| a website route `/docs/anything` | silence |
| a 4-backtick block containing 3-backtick lines | parsed as **one** block |
| a `nocompile` Compact block | not compiled |

Notice that most rows expect **silence**. Testing that the tool stays quiet when it should is as important as testing that it complains. (Lesson 1: knowing what NOT to report.)

### A true story: the tool found a bug in itself

While this course was being written, docs-drift was run on the course's own files. It reported a broken link in Lesson 3, on a line that shows an example link written inside **double** backticks:

```text
`` `[x](./ghost.md)` ``
```

That's inline code, so it should have been ignored. The bug: the tool's pattern for inline code only understood **single** backticks. The Markdown rules (CommonMark) say a code span opened with two backticks closes only at the next **two** backticks.

The fix followed the professional order:
1. **Write a test that fails** because of the bug. (It did: 14 passed, 1 failed.)
2. **Fix the code** until that test passes.
3. **Run all the tests** to make sure the fix didn't break anything else. (15 of 15 passed.)

Writing the test first proves two things: that the test really catches the bug, and that the fix really fixes it. And the bug can never quietly come back, because the test would fail. Find this test in `test/links-and-compact.test.js`: it's the one named `links inside double-backtick inline code are ignored`.

## Part D: The fake npm

The packages check asks npm questions over the internet. That's a problem for tests:

- **Slow**: network requests take time.
- **Fragile**: no internet means the tests fail.
- **Unpredictable**: whenever someone publishes a new version, the "right answer" changes.

So `test/packages.test.js` uses a **fake**: a pretend npm that always gives the same answers. Open the file and find this:

```js
const REGISTRY = {
  '@acme/widget': {
    'dist-tags': { latest: '2.1.0' },
    versions: { '1.0.0': { deprecated: 'security issue, upgrade' }, '2.1.0': {} },
  },
  ...
};
```

That's a made-up npm containing an invented organisation, `@acme`. The test hands this fake to the packages check instead of the real internet. It works because of how `checkPackages` was written:

```js
export async function checkPackages(docs, config, { fetchImpl = fetch } = {}) {
```

`fetchImpl = fetch` means "use the real internet (`fetch`) **unless** someone passes in something else". Normal runs use the real thing; tests pass in the fake.

> **Lesson:** write code so its connections to the outside world can be swapped out. That's what makes it testable.

It's also why `evaluateRefs` is a separate function: it takes data in and gives findings back, with **no** network involved. Functions like that are called **pure functions**, and they're the easiest kind to test.

## Part E: Try it yourself

**Step 1. Run all the tests:**

```bash
npm test
```

At the end you should see:

```text
ℹ tests 15
ℹ pass 15
ℹ fail 0
```

Read the list of test names above that. Each one is a sentence describing a behaviour. Can you match each to something from Lessons 1 to 5?

**Step 2. Run one file only:**

```bash
node --test test/scan.test.js
```

**Step 3. Break something on purpose.** Plant a change in the fixture: make the broken link point to a file that exists.

```bash
sed -i 's/nope\.mdx#intro/install.mdx#intro/' test/fixtures/docs/index.md
npm test
```

Now you'll see:

```text
✖ only the genuinely broken relative link is reported
ℹ pass 14
ℹ fail 1
```

Scroll up to the failure details. The test expected **1** finding and got **0**. **This is a test doing its job:** something changed, and the test noticed straight away.

**Step 4. Fix it again:**

```bash
git checkout test/fixtures/docs/index.md
npm test
```

All 15 pass again.

**Step 5. Write your first test.** Open `test/packages.test.js` and find the test named `semver: numeric comparison, prereleases, and breaking detection`. Add this line inside it, just before its closing `});`:

```js
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0); // equal versions
```

Run `npm test`. Does it pass? Now change the `0` at the end to `1` and run it again. Read the failure message: it tells you what it expected and what it actually got. Change it back to `0`.

---

## What you learned

- A **test** sets something up, runs the code, and **asserts** the result.
- Tests give **proof**, catch **regressions**, and **document** behaviour.
- **Fixtures** contain planted problems *and* planted traps; testing silence matters.
- A **fake** replaces slow, unpredictable things (like the internet) with fixed answers.
- Code that lets its outside connections be swapped (`fetchImpl = fetch`) is **testable**.
- **Pure functions** (data in, result out, no outside world) are the easiest to test.

## Check your understanding

Answers: [answers.md](answers.md#lesson-7).

1. What are the three parts of a test?
2. Why don't the tests use the real npm?
3. In `checkPackages(docs, config, { fetchImpl = fetch })`, what does `fetchImpl = fetch` mean?
4. Why do most rows in the fixture table expect **silence**?
5. In Step 3, a test failed. Was that bad? Explain.
6. What is a regression?

---

Next: [Lesson 8: Working with an open source team](08-working-with-open-source.md)
