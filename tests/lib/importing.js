// Shared steps for the Import cases: choosing a file in the open New Deck or
// Add cards sheet the way Josh does, and reading what the sheet reports.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { tap, waitFor } = require('./browser');

// Writes `content` (a string, or a Buffer for exact bytes) to a file called
// `name` and picks it with the open sheet's Choose file button. Returns once the
// New Deck sheet has read the file, unless `untilRead` is false.
async function importFile(page, content, name = 'cards.csv', untilRead = true) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flashcards-import-'));
    const file = path.join(dir, name);
    fs.writeFileSync(file, content);
    try {
        const [chooser] = await Promise.all([
            page.waitForFileChooser(),
            tap(page, '.modal-overlay .modal-btn', { text: 'Choose file' }),
        ]);
        await chooser.accept([file]);
        // The New Deck sheet shows the file's name once it is read, and only then
        // lets Add through.
        if (untilRead) await waitFor(page, 'the file to be read', () => document.querySelector('.modal-title').textContent !== 'Add deck'
            || (!!document.querySelector('.import-picker .modal-text') && !document.querySelector('.modal-btn:disabled')));
    } finally {
        // The app reads the file right after the chooser accepts; the page holds
        // its own copy by the time the sheet shows a result, so cleanup waits.
        page.once('close', () => fs.rmSync(dir, { recursive: true, force: true }));
    }
}

// Unchecks or checks the open sheet's Shuffle box to match `on`.
async function setShuffle(page, on) {
    const now = await page.evaluate(() => document.querySelector('.shuffle-option input').checked);
    if (now !== on) await tap(page, '.shuffle-option input');
}

// The text of the sheet's result line (null when none) and refusal (null when none).
const importResult = (page) => page.evaluate(() => {
    const text = (sel) => { const e = document.querySelector(sel); return e ? e.textContent.trim() : null; };
    return { message: text('.import-result'), error: text('.form-error') };
});

// Waits until the sheet shows a result or a refusal, and returns it.
async function importOutcome(page) {
    await page.waitForFunction(() => document.querySelector('.import-result, .form-error'), { timeout: 20000 });
    return importResult(page);
}

// The stored [Front, Back] pairs of the named Deck in position order.
const storedPairs = (page, deckName) => page.evaluate((deckName) => {
    const deck = JSON.parse(storage.getItem('decks')).find((d) => d.name === deckName);
    return JSON.parse(storage.getItem('words')).filter((w) => w.deckId === deck.id)
        .sort((a, b) => a.position - b.position).map((w) => [w.text, w.definition]);
}, deckName);

module.exports = { importFile, setShuffle, importResult, importOutcome, storedPairs };
