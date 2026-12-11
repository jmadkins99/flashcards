# AGENTS.md

Working agreement for flashcards.

## Screenshot tool

Take the screenshot check's images with
`node tests/tools/screens.js <out-dir> <screens-module>`, which serves the
app itself on a free port and uses the `flashcards-local:` namespace (usage
under "Screenshot script" in `tests/README.md`, example module
`tests/tools/screens.example.js`).

## Tests

Runner mechanics are in `tests/README.md`; run only the cases your ticket
touches, as it says. Differences in this repo:

- Case files are `tests/cases/NN-name.js` with unique numbers. The bootstrap
  ticket uses 01-09; later tickets take ranges 10-99 and up.
- The scheduler's Node cases are the files in `tests/scheduler/cases/`: add a
  file there and the one suite case `tests/cases/09-scheduler-cases.js` runs
  it (see `tests/scheduler/run.js`), with no browser.
- After changing `tests/run.sh`, run `bash tests/check-runner.sh`; after
  changing `tests/cache-bust.sh`, run `bash tests/check-cache-bust.sh`.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues (jmadkins99/flashcards), managed with `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
