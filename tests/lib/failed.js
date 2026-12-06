// Shared steps for the Failed words cases: open Settings, find a word's row.
const { tap, waitFor } = require('./browser');
const { setValue } = require('./forms');

async function openSettings(page) {
    await tap(page, '.settings-btn');
    await waitFor(page, 'Settings', () => !!document.querySelector('.modal-title'));
}

// Marks the row of the Failed word `text` with data-row, so later steps can
// reach inside it.
const rowSel = (text) => `.failed-word[data-text="${text}"]`;
async function markRows(page) {
    await page.evaluate(() => document.querySelectorAll('.failed-word').forEach((r) =>
        r.setAttribute('data-text', r.querySelector('.failed-word-name').textContent)));
}

async function tapIn(page, text, buttonText) {
    await markRows(page);
    await tap(page, `${rowSel(text)} .modal-btn`, { text: buttonText });
}

async function typeIn(page, text, field, value) {
    await markRows(page);
    await setValue(page, `${rowSel(text)} [aria-label="${field}"]`, value);
}

const listed = (page) => page.evaluate(() =>
    Array.from(document.querySelectorAll('.failed-word-name')).map((e) => e.textContent).sort());

module.exports = { openSettings, tapIn, typeIn, listed };
