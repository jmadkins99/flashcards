# AGENTS.md

This file is the working agreement for flashcards.

`main` is protected by the [protect main](https://github.com/jmadkins99/flashcards/rules/28859719) ruleset: direct pushes are blocked and PRs merge by squash only.

## Screenshot tool

Take the screenshot check's images with
`node tests/tools/screens.js <out-dir> <screens-module>`, which serves the
app itself and uses the `flashcards-local:` namespace (usage
under "Screenshot script" in `tests/README.md`, example module
`tests/tools/screens.example.js`).

## Tests

Runner mechanics are in `tests/README.md`. These are the differences in
this repo:

- Case files are `tests/cases/NN-name.js` with unique numbers. The bootstrap
  ticket uses 01-09; later tickets take ranges 10-99 and up.
- The scheduler's Node cases are the files in `tests/scheduler/cases/`: add a
  file there and the one suite case `tests/cases/09-scheduler-cases.js` runs
  it (see `tests/scheduler/run.js`), with no browser.
- The runner, lock, runner self-test, cache-bust check and screenshot core
  come from web-test-kit, pinned in `tests/package.json`. Never edit them under
  `node_modules`; change the kit as `tests/README.md` says.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues (jmadkins99/flashcards), managed with `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
