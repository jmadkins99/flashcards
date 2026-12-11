// Shared steps for the Add deck and Add cards cases.
const { tap, waitFor } = require('./browser');
const { setValue } = require('./forms');

const NAME = 'input[aria-label="Deck name"]';
const FRONT = 'textarea[aria-label="Front"]';
const BACK = 'textarea[aria-label="Back"]';
const BOTH_WAYS = 'input[aria-label="Study both ways"]';

// Opens Add deck and fills the name, and turns Study both ways on when asked;
// does not press Add.
async function fillAddDeck(page, name, bothWays) {
    await tap(page, '.add-deck-btn');
    await waitFor(page, 'the Add deck sheet', () => !!document.querySelector('.modal-overlay input'));
    await setValue(page, NAME, name);
    if (bothWays) await tap(page, BOTH_WAYS);
}

const pressAdd = (page) => tap(page, '.modal-overlay .modal-btn', { text: 'Add' });
const sheetClosed = (page) => waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));

// Opens the named Deck's Add cards sheet.
async function openAddCards(page, deckName) {
    await rowTap(page, deckName, 'Add cards');
    await waitFor(page, 'the Add cards sheet', () => !!document.querySelector('.modal-overlay textarea'));
}

// Types a Front and a Back into the open Add cards sheet and presses Add.
async function typeCard(page, front, back) {
    await setValue(page, FRONT, front);
    await setValue(page, BACK, back);
    await pressAdd(page);
}

// With the Add cards sheet open, adds each [front, back] and waits for the
// boxes to clear after each. Leaves the sheet open.
async function addEach(page, cards) {
    for (const [front, back] of cards) {
        await typeCard(page, front, back);
        await waitFor(page, 'the Front box to clear', (sel) => document.querySelector(sel).value === '', FRONT);
    }
}

// Adds cards to a Deck through its sheet and closes it with Done.
async function addCards(page, deckName, cards) {
    await openAddCards(page, deckName);
    await addEach(page, cards);
    await tap(page, '.modal-overlay .modal-btn', { text: 'Done' });
    await sheetClosed(page);
}

// Makes an empty Deck start to finish, then gives it one Card per line of
// `fronts`, each with the Back "the meaning of <Front>". Studies both ways
// unless `bothWays` is false.
async function addDeck(page, name, fronts, { bothWays = true } = {}) {
    await fillAddDeck(page, name, bothWays);
    await pressAdd(page);
    await sheetClosed(page);
    if (fronts) await addCards(page, name, fronts.split('\n').map((f) => [f, 'the meaning of ' + f]));
}

const deckRows = (page) => page.evaluate(() =>
    Array.from(document.querySelectorAll('.deck-row .deck-name')).map((r) => r.textContent.trim()));
const formError = (page) => page.evaluate(() => {
    const e = document.querySelector('.form-error');
    return e ? e.textContent.trim() : null;
});
// The stored [Front, Back] pairs of the named Deck in position order.
const storedPairs = (page, deckName) => page.evaluate((deckName) => {
    const deck = JSON.parse(storage.getItem('decks')).find((d) => d.name === deckName);
    return JSON.parse(storage.getItem('words')).filter((w) => w.deckId === deck.id)
        .sort((a, b) => a.position - b.position).map((w) => [w.text, w.definition]);
}, deckName);
// The stored Fronts of the named Deck in position order.
const storedWords = async (page, deckName) => (await storedPairs(page, deckName)).map(([front]) => front);

// Everything stored about Cards and their Directions, parsed.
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

// Opens a Deck's "⋯" menu and taps the item.
async function menuTap(page, deckName, item) {
    await rowTap(page, deckName, 'More for ' + deckName);
    await tap(page, '.deck-menu .deck-btn', { text: item });
}

module.exports = { waitForDeckCounts, rowTap, openAddCards, typeCard, addEach, addCards, sheetClosed, menuTap, storedWordRecords, deckCounts, appErrors, NAME, FRONT, BACK, BOTH_WAYS, fillAddDeck, pressAdd, addDeck, deckRows, formError, storedWords, storedPairs };
