# Coding standards

Read at review. CI already enforces what a script can check (`tests/cache-bust.sh`
and the shell checks); these are the judgement calls.

## Tests: drive the app, not its insides

- A case drives the app the way Josh does (taps, typed text, swipes) and checks
  what he sees or what the schedule says. It does not check internal state
  shapes or how a component is built. Reading saved data is fine when what
  the case checks is that something was saved or survives a reload or a sync.
- Wait for a condition with `waitFor`, never a fixed sleep, and tap with `tap`
  (a real pointer event), not `el.click()` inside `page.evaluate`.
- The scheduler's cases live in `tests/scheduler/cases/` and call the
  scheduler module directly; it has no DOM, storage or network.

## App code

- The accent colour is read through `var(--accent)` and its siblings, never a
  literal hex, so the daily rotation reaches every use.
- Handle only failures the app's real use can produce.
