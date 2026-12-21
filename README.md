# Flashcards

Spaced-repetition flashcards on Anki's scheduling, built on gym-tracker's
stack and look. Live at https://jmadkins99.github.io/flashcards/

Terms (Deck, Word, Card, Grade and so on) are defined in `GLOSSARY.md`.

## Tech stack

- React 18 and Babel standalone from a CDN, no build step.
- GitHub Pages, deployed by `.github/workflows/tests.yml` on each merge to
  `main`. A pull request can only merge once that workflow's `kit / test` check
  passes.
- Puppeteer end-to-end tests in `tests/`, plus a Node seam for the scheduler.

## Development

Needs Python, Node and Chrome.

```bash
python -m http.server 8004   # then open http://localhost:8004/
cd tests && bash run.sh      # full test suite; installs its npm packages
```

Served from `localhost`, the app uses its own `flashcards-local:` storage, so
it never touches live data.

## Importing cards

A .csv, .tsv or .txt file can fill a Deck from the New Deck or Add cards
sheet. The file format, with examples, is in
[docs/import-format.md](docs/import-format.md); point an agent at it to get a
file that imports the first time.

