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
// Waits for the named Deck's row to show these counts, as Josh would see them.
const waitForDeckCounts = (page, deckName, counts) => waitFor(page, 'the ' + deckName + ' row to show ' + counts, (deckName, counts) => {
    const row = Array.from(document.querySelectorAll('.deck-row')).find((r) =>
        r.querySelector('.deck-name').textContent.trim() === deckName);
    return !!row && row.querySelector('.deck-counts').textContent.trim() === counts;
}, deckName, counts);
// Chrome logs every 404, 5xx and failed request on its own; the app has no say.
const appErrors = (errors) => errors.filter((e) => !/Failed to load resource/.test(e));

// Taps the button with this label (or aria-label) inside the named Deck's row.
async function rowTap(page, deckName, label) {
    const handle = await page.evaluateHandle((deckName, label) =>
        Array.from(document.querySelectorAll('.deck-row')).find((r) =>
            r.querySelector('.deck-name').textContent.trim() === deckName)
            .querySelectorAll('button'), deckName, label);
    const buttons = await handle.getProperties();
    for (const b of buttons.values()) {
        const el = b.asElement();
        const text = await el.evaluate((e) => e.textContent.trim() + '|' + (e.getAttribute('aria-label') || ''));
        if (text.split('|').includes(label)) return tap(page, el);
    }
    throw new Error(`no "${label}" button in the row of ${deckName}`);
}

// Opens Add words on a Deck and fills the Paste; does not press Add.
async function fillAddWords(page, deckName, paste) {
    await rowTap(page, deckName, 'Add words');
    await waitFor(page, 'the Add words sheet', () => !!document.querySelector('.modal-overlay textarea'));
    await setValue(page, PASTE, paste);
}

// Opens a Deck's "⋯" menu and taps the item.
async function menuTap(page, deckName, item) {
    await rowTap(page, deckName, 'More for ' + deckName);
    await tap(page, '.deck-menu .deck-btn', { text: item });
}

module.exports = { waitForDeckCounts, rowTap, fillAddWords, menuTap, storedWordRecords, deckCounts, appErrors, NAME, PASTE, fillAddDeck, pressAdd, addDeck, deckRows, formError, notice, storedWords };
