// Shared steps for the Add deck cases.
const { tap, waitFor } = require('./browser');
const { setValue } = require('./forms');

const NAME = 'input[aria-label="Deck name"]';
const PASTE = 'textarea[aria-label="Words"]';

// Opens Add deck and fills the name and the Paste; does not press Add.
async function fillAddDeck(page, name, paste) {
    await tap(page, '.add-deck-btn');
    await waitFor(page, 'the Add deck sheet', () => !!document.querySelector('.modal-overlay textarea'));
    await setValue(page, NAME, name);
    await setValue(page, PASTE, paste);
}

const pressAdd = (page) => tap(page, '.modal-overlay .modal-btn', { text: 'Add' });

// Makes a Deck start to finish and waits for the sheet to close.
async function addDeck(page, name, paste) {
    await fillAddDeck(page, name, paste);
    await pressAdd(page);
    await waitFor(page, 'the Add deck sheet to close', () => !document.querySelector('.modal-overlay'));
}

const deckRows = (page) => page.evaluate(() =>
    Array.from(document.querySelectorAll('.deck-row .deck-name')).map((r) => r.textContent.trim()));
const formError = (page) => page.evaluate(() => {
    const e = document.querySelector('.form-error');
    return e ? e.textContent.trim() : null;
});
const notice = (page) => page.evaluate(() => {
    const e = document.querySelector('.deck-notice');
    return e ? e.textContent.trim() : null;
});
// The stored Words of the named Deck in position order, as Josh could see them
// by studying: just their texts.
const storedWords = (page, deckName) => page.evaluate((deckName) => {
    const deck = JSON.parse(storage.getItem('decks')).find((d) => d.name === deckName);
    return JSON.parse(storage.getItem('words')).filter((w) => w.deckId === deck.id)
        .sort((a, b) => a.position - b.position).map((w) => w.text);
}, deckName);

// Everything stored about Words and Cards, parsed.
const storedWordRecords = (page) => page.evaluate(() => ({
    words: JSON.parse(storage.getItem('words') || '[]'),
    cards: JSON.parse(storage.getItem('cards') || '[]'),
}));
// The row's New / Learning / Due line.
const deckCounts = (page, deckName) => page.evaluate((deckName) => {
    const row = Array.from(document.querySelectorAll('.deck-row')).find((r) =>
        r.querySelector('.deck-name').textContent.trim() === deckName);
    return row.querySelector('.deck-counts').textContent.trim();
}, deckName);
// Chrome logs every 404, 5xx and failed request on its own; the app has no say.
const appErrors = (errors) => errors.filter((e) => !/Failed to load resource/.test(e));

module.exports = { storedWordRecords, deckCounts, appErrors, NAME, PASTE, fillAddDeck, pressAdd, addDeck, deckRows, formError, notice, storedWords };
