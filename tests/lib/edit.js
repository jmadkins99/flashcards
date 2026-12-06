// Shared steps for the Edit sheet cases: a Deck of studied Words, the pencil,
// and the sheet's fields.
const { tap, waitFor } = require('./browser');
const { setValue } = require('./forms');
const { addDeck } = require('./decks');
const { openDeck } = require('./study');
const { dictionary } = require('./dictionary');

// Makes a Deck of Words with Definitions and opens it on the Flashcards tab.
async function studyDeck(page, name, paste) {
    dictionary(page);
    await addDeck(page, name, paste);
    await waitFor(page, 'every Definition', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
    await openDeck(page, name);
}

async function openSheet(page) {
    await tap(page, '.edit-pencil');
    await waitFor(page, 'the edit sheet', () => !!document.querySelector('.modal-overlay [aria-label="Word"]'));
}

const sheetValues = (page) => page.evaluate(() => ({
    text: document.querySelector('.modal [aria-label="Word"]').value,
    definition: document.querySelector('.modal [aria-label="Definition"]').value,
}));

async function fillSheet(page, text, definition) {
    await setValue(page, '.modal [aria-label="Word"]', text);
    await setValue(page, '.modal [aria-label="Definition"]', definition);
}

const sheetButton = (page, label) => tap(page, '.modal-overlay .modal-btn', { text: label });

const sheetError = (page) => page.evaluate(() => {
    const e = document.querySelector('.modal .form-error');
    return e ? e.textContent.trim() : null;
});

const sheetOpen = (page) => page.evaluate(() => !!document.querySelector('.modal-overlay'));

module.exports = { studyDeck, openSheet, sheetValues, fillSheet, sheetButton, sheetError, sheetOpen };
