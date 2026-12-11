// Shared steps for the Edit sheet cases: a Deck of studied Cards, the pencil,
// and the sheet's fields.
const { tap, waitFor } = require('./browser');
const { setValue } = require('./forms');
const { addDeck } = require('./decks');
const { openDeck } = require('./study');

const FRONT = '.modal [aria-label="Front"]';
const BACK = '.modal [aria-label="Back"]';

// Makes a Deck with a Card per line of `fronts` and opens it on the Flashcards tab.
async function studyDeck(page, name, fronts) {
    await addDeck(page, name, fronts);
    await openDeck(page, name);
}

async function openSheet(page) {
    await tap(page, '.edit-pencil');
    await waitFor(page, 'the edit sheet', () => !!document.querySelector('.modal-overlay [aria-label="Front"]'));
}

const sheetValues = (page) => page.evaluate((front, back) => ({
    front: document.querySelector(front).value,
    back: document.querySelector(back).value,
}), FRONT, BACK);

async function fillSheet(page, front, back) {
    await setValue(page, FRONT, front);
    await setValue(page, BACK, back);
}

const sheetButton = (page, label) => tap(page, '.modal-overlay .modal-btn', { text: label });

const sheetError = (page) => page.evaluate(() => {
    const e = document.querySelector('.modal .form-error');
    return e ? e.textContent.trim() : null;
});

const sheetOpen = (page) => page.evaluate(() => !!document.querySelector('.modal-overlay'));

module.exports = { studyDeck, openSheet, sheetValues, fillSheet, sheetButton, sheetError, sheetOpen };
