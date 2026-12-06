// What this test covers
// ----------------------
// Rename refuses an empty name and a clash (ignoring case), and the Decks
// list re-sorts alphabetically.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setValue } = require('../lib/forms');
const { PASTE, pressAdd, addDeck, deckRows, formError, notice, storedWords, storedWordRecords, appErrors, rowTap, fillAddWords, menuTap } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addDeck(page, 'Beta', 'one');
        await addDeck(page, 'Gamma', 'two');
        await menuTap(page, 'Gamma', 'Rename');
        await waitFor(page, 'the Rename sheet', () => !!document.querySelector('.modal-overlay input'));
        await setValue(page, 'input[aria-label="Deck name"]', '   ');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Rename' });
        await waitFor(page, 'the empty-name message', () => !!document.querySelector('.form-error'));
        eq(await formError(page), 'Enter a deck name.', 'an empty name is refused');
        await setValue(page, 'input[aria-label="Deck name"]', 'bETA');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Rename' });
        await waitFor(page, 'the clash message', () => document.querySelector('.form-error').textContent.includes('bETA'));
        eq(await formError(page), 'A deck named "bETA" already exists.', 'a clash is refused');
        eq(await deckRows(page), ['Beta', 'Gamma'], 'the refused names changed nothing');
        await setValue(page, 'input[aria-label="Deck name"]', 'Alpha');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Rename' });
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        eq(await deckRows(page), ['Alpha', 'Beta'], 'the renamed Deck moved to its alphabetical place');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Rename keeps names unique and the list sorted.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
