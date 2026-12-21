# Tests

Integration tests for flashcards. They drive the app in a headless Chrome
browser, seed state, and verify what the user sees, plus a Node seam for the
scheduler.

## Run the tests

```bash
cd tests
bash run.sh                # everything
bash run.sh 01             # just case 01
bash run.sh 01 scheduler   # every case either filter matches
bash run.sh scheduler      # just the scheduler's cases
TEST_JOBS=1 bash run.sh 01 # one at a time
TEST_SHARD=2/4 bash run.sh # every 4th case from the 2nd: one of CI's four slices
```

Cases run 8 at a time, one per job slot, and each slot keeps one Chrome for
the whole run. A case connects to its slot's Chrome (the runner passes the
endpoint in `TEST_CHROME_WS`) and works in a fresh browser context of its own,
with its own localStorage, closed when the case ends. A case run by hand
(`node cases/<case>.js`) starts and closes a Chrome of its own. If a slot's
Chrome dies, the runner starts a new one and the case that was on it goes
through the retry. Results are reported in filename order, and each case's
output is printed whole.

`TEST_JOBS=n` changes the number of slots (default 8). `TEST_CASE_TIMEOUT=n`
changes the 120 second limit after which a hung case is killed and counted as
a failure.

**JSX compiled once per run.** The runner runs `lib/precompile.js`
(`KIT_PRECOMPILE_SCRIPT`, which calls the kit's `precompileApp`) before the
cases start; the kit's `lib/server.js` (told by `TEST_COMPILED_DIR`) then serves the
compiled files and an `index.html` that loads them as plain scripts without
Babel. The app on disk is untouched. `TEST_PRECOMPILE=0` serves the page as it
ships.

**Retries.** A case that fails is rerun once, alone. If the retry passes, the
case is listed as FLAKY and does not fail the run, but look into it.

**Last run.** Every run replaces `tests/.last-run/` (git-ignored) with one
`<case>.log` per case plus `summary.txt`, which lists the failed, FLAKY and
passed cases with their timings. After a failure, read the log
instead of rerunning.

**Shards.** `TEST_SHARD=i/n` runs every n-th case, starting at the i-th, so
CI can split the suite across runners.

Locally, run only the cases your change touches (a pattern is a substring of
the case name). CI's `shard 1`-`shard 4` run the full suite and the required
check `kit / test` also depends on the `?v= bump`, `shellcheck` and
`precompile` jobs, so push and let them run; a full
local `bash run.sh` is optional. If you do run it in full, start with
`bash node_modules/web-test-kit/cache-bust.sh` (a full run does it anyway).

Never pipe a run through `tail` or `head`; redirect it to a file instead.

**`TEST_CASES`.** When it is set but empty, or names a case that doesn't exist,
`run.sh` exits non-zero before anything runs: check the list it came from rather than
unsetting it, unless you do mean a full run.

**Where the runner comes from.** The runner (`run.sh`), the machine-wide test
lock, the runner self-test, the slot-Chrome helper, the browser, server,
assert and clock helpers, the cache-bust check, the shellcheck and precompile
checks and the screenshot core come from
[`web-test-kit`](https://github.com/jmadkins99/web-test-kit), pinned in
`tests/package.json`. Never edit them under `node_modules`: fix them in the kit
repo, tag a release and bump the pin here. `run.sh` here is a thin script that
starts the kit's runner, and `test-kit.config.sh` holds flashcards' settings
(lock name, 8 jobs, `America/Phoenix`, the JSX precompile script and the
kit's cache-bust check as the guardrail a full run starts with). The kit's
README documents the config file. Its CI runs the runner self-test, so this
repo's CI does not.

**Duplicate numbers.** Two case files sharing a number prefix are refused
before anything runs.

### Machine-wide test lock

Only one run at a time on the machine, across every web app that uses the kit,
so concurrent sessions stop slowing each other down. The convention (where the
lock lives, what it holds, stale takeover, release) is in the kit's README,
under "The machine-wide test lock". If a run waits on a holder that is not a
test run (a crash left a pid that was reused), delete that lock.

### Requirements

Node, Chrome (found in the usual places; `CHROME_PATH` overrides) and the npm
packages `run.sh` installs on first run, again when the installed web-test-kit's
version is not the tag pinned in `package.json`, and again whenever
`package.json` names a package that `node_modules` lacks (`tools/screens.js` doesn't install: it stops and says to run `cd tests && npm install`). `tests/node_modules` holds React,
ReactDOM and @babel/standalone because `lib/cdn.js` answers the app's unpkg
requests from there, so the suite needs no network and tests the versions
`index.html` asks for. React stays on 18 (19 dropped the UMD builds) and Babel
on 7.

### Sync cases

Case 80 runs `sync/sync.js` inside `firebase emulators:exec` (the Auth and
Firestore emulators with `firebase/firestore.rules`; needs Java 21+ and ports
9199 and 8180, so no other case may use them). The page opts in to Firebase
with `localStorage 'flashcards.firebaseDev'`, and `lib/cdn.js` serves the
Firebase SDK from the `firebase` npm package. Case 81 checks that without the
opt-in Firebase stays off. To try sync by hand, run `bash tests/emulators.sh`
and set that key in the page.

Case 90 runs `sync/merge.js` the same way but on its own emulator ports
(`firebase/firebase.merge.json`, 9299 and 8280, which the page is told
through `localStorage 'flashcards.emulatorPorts'`), so it can run beside case
80. It covers merging and tombstones.

## CI

`.github/workflows/tests.yml` calls the kit's shared workflow as the job `kit`:
four `shard` jobs run the suite, `?v= bump` runs the kit's cache-bust check,
the app's `shellcheck` and `precompile` jobs run the kit's other checks, and
`kit / test` is the one required check. On the merge push to `main` the
other jobs are skipped and `kit / test` still runs and accepts that (the
ruleset only merges a green, up-to-date branch),
and `build` and `deploy` publish to GitHub Pages.

**Docs-only pushes skip the suite.** The kit's `changes` job diffs the branch
against its merge base with `origin/main`. When every changed file is an existing file that was
only modified and is a doc, the shards and the `shellcheck` and `precompile`
jobs only echo and pass (`?v= bump` still runs), and `kit / test` stays green.
`docs-paths` in `tests.yml` says what counts as a doc: `[A-Z]*.md`, any Markdown file whose path starts with a capital letter (today
the root `AGENTS.md`, `CODING_STANDARDS.md`, `GLOSSARY.md` and `README.md`),
`tests/README.md`, and everything under `docs/adr/` and `docs/agents/`.
`docs/import-format.md` is not one, because case 55 reads it. An added,
deleted or renamed file, or any other file, runs the whole suite, and so does
a manual run.

## How to add a test

1. Pick the next free number in your range and add `cases/NN-name.js`; copy
   `cases/01-shell-empty-state-and-tab-switch.js` for the shape (start a
   server, `launch()`, drive the page, assert, close in `finally`).
2. For a scheduler case, add `scheduler/cases/NN-name.js` exporting an async
   function that throws when the scheduler is wrong; `scheduler/run.js` runs
   every file there inside suite case `09-scheduler-cases`.
3. Wait with `waitFor`, tap with `tap`, move the clock with `setNow`, and never
   sleep for a fixed time.
4. To prove a case is real, break the code it covers and watch it go red.

## Directory layout

- `run.sh`: thin, starts web-test-kit's runner. `test-kit.config.sh`:
  flashcards' settings for it.
- `cases/`: the suite. `scheduler/`: the scheduler's Node seam.
- `lib/`: `browser.js` (the kit's browser core with this app's settings),
  `cdn.js`, `precompile.js` (the runner's precompile script), `paths.js` and
  the app helpers. `server.js`, `assert.js` and `clock.js` are the kit's:
  `require('web-test-kit/lib/server')` and so on.
- `tools/screens.js`: the screenshot script, flashcards' hook on the kit's `lib/screens.js`.

## Screenshot script

`tools/screens.js` is flashcards' hook (serving, seeding, the 127.0.0.1 guard)
on web-test-kit's `lib/screens.js`, which walks the screens (hook documented in
the kit's README). It serves the app on its own free port, walks a list of
screens and writes a phone (390x844, DPR 2) and a desktop (1280x900) PNG of
each, printing every path. It never touches real data (the namespace is
`flashcards-local:`), stops its server and Chrome even when a screen fails,
and does not take the test lock. It is not a case: `run.sh` only runs
`cases/`.

```bash
node tests/tools/screens.js <out-dir> <screens-module>
node tests/tools/screens.js /tmp/shots tests/tools/screens.example.js
```

The screens module (see `tools/screens.example.js` and the header of
`screens.js`) exports `{ seed, screens: [{ name, run? }] }`. Files are
`NN-<name>-<size>.png`.
