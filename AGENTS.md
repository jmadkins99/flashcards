# AGENTS.md

Working agreement for flashcards.

## Getting to main

`main` is protected by the ruleset "protect main": no direct pushes; merge
only by squash, once the `test` check is green on a branch up to date with
`main`. So start each ticket on a fresh branch off an up-to-date `main`
(`git checkout main && git pull && git checkout -b feat/<name>`), and merge
it as `C:/Users/josh/Documents/programming/workflow/docs/merging/merging-a-pr.md`
says.

## Screenshot check: only what tests can't cover

If a change has something the E2E tests can't verify (how it looks or feels),
screenshot the changed screens at phone and desktop sizes and show them to
Josh as the root AGENTS.md says (Showing Josh screenshots). Take them with
`node tests/tools/screens.js <out-dir> <screens-module>`, which serves the
app itself and uses the `flashcards-local:` namespace (usage under "Screenshot
script" in `tests/README.md`, example module `tests/tools/screens.example.js`).
Wait for his OK before the PR is marked ready or merged; a change the tests
fully cover needs no check.

When Josh asks for localhost, serve the app with this command, and stop the
server once he has replied:

```bash
python -m http.server 8004 --directory /c/Users/josh/Documents/programming/flashcards
```

When Josh asks for localhost, end the reply with the link and a short list
of what to click and what should happen.

## Tests

Locally, run only the cases your ticket touches, by a substring of the case
name (`run.sh 01`, `run.sh scheduler`):

```bash
cd tests && bash run.sh <pattern>
```

The CI shards (`shard 1`-`shard 4`) run the full suite and are the gate before
merge, so push and let them run; a full local `bash run.sh` is optional
(`TEST_JOBS=n` sets the job count, `TEST_SHARD=i/n` runs one slice).

Case files are `tests/cases/NN-name.js`, and their numbers are unique. The
bootstrap ticket uses 01-09; later tickets take ranges 10-99 and up.

The scheduler's Node cases are the files in `tests/scheduler/cases/`: add a
file there and the one suite case `tests/cases/09-scheduler-cases.js` runs
it (see `tests/scheduler/run.js`), with no browser.

Every run replaces `tests/.last-run/` (git-ignored) with one `<case>.log` per
case run plus `summary.txt` (failed, FLAKY and passed cases with timings).
After a failure, read `tests/.last-run/<case>.log` instead of rerunning the
suite, and never pipe a run through `tail` or `head` (redirect it to a file
instead).

A case that failed and passed on its retry is listed as FLAKY and does not
fail the run, but look into it rather than ignoring it.

`TEST_CASES` set but empty, or naming a case that doesn't exist, exits
non-zero before anything runs: check the list it came from rather than
unsetting it, unless you do mean a full run.

After changing `tests/run.sh`, run `bash tests/check-runner.sh`, the
runner's own self-test; after changing `tests/cache-bust.sh`, run
`bash tests/check-cache-bust.sh` (CI's `guardrails` job runs both).

Only one test run happens at a time across gym-tracker, kanban and
flashcards, through a lock (`machine-test-run.lock` in the temp folder)
described under "Machine-wide test lock" in `tests/README.md`. If a run waits
on a holder that is not a test run (a crash left a pid that was reused),
delete that lock.

## CI

On a branch push, `shard 1`-`shard 4` split the full suite across four
runners (`TEST_SHARD` in `tests/run.sh`) and `guardrails` runs the `?v=`
check and the shell checks, and `test` passes only if all of them did. On the
merge push to `main` those are skipped and `test` accepts that, which is safe
since the ruleset merges only an up-to-date green branch, and `deploy`
publishes to GitHub Pages. Port **8004** is flashcards'; gym-tracker owns
8000, public-gym-app 8001, kanban 8003.

## Notes on the app

- Static site: React 18 + Babel standalone from a CDN, no build step, so
  editing a file and reloading is the whole dev cycle.
- Every local script and stylesheet in `index.html` carries the same `?v=N`;
  a change under `js/` or `css/` bumps all of them (`tests/cache-bust.sh`
  enforces it, and a full `run.sh` runs it first).
- Phones render the app at 0.75 scale, so a 44px tap target is 59 CSS px.
- `localStorage` is namespaced by path (`js/utils.js`): served from
  `localhost` it is `flashcards-local:`, so **the local tab starts empty and
  never touches the real `flashcards:` data**.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues (jmadkins99/flashcards), managed with `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
