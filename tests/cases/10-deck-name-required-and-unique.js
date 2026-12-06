// What this test covers
// ----------------------
// Add deck refuses an empty name and a name that clashes with an existing Deck
// (ignoring case), each with a message, and makes no Deck then.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setValue } = require('../lib/forms');
const { NAME, PASTE, fillAddDeck, pressAdd, addDeck, deckRows, formError, notice, storedWords } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);

        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await fillAddDeck(page, '   ', 'alpha');
        await pressAdd(page);
        await waitFor(page, 'the empty-name message', () => !!document.querySelector('.form-error'));
        eq(await formError(page), 'Enter a deck name.', 'a blank name is refused with a message');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Cancel' });
        eq(await deckRows(page), [], 'the refused name made no Deck');

        await addDeck(page, 'Verbs', 'run');
        eq(await deckRows(page), ['Verbs'], 'a named Deck is made');

        await fillAddDeck(page, 'vERBS', 'walk');
        await pressAdd(page);
        await waitFor(page, 'the clash message', () => !!document.querySelector('.form-error'));
        eq(await formError(page), 'A deck named "vERBS" already exists.', 'a clashing name is refused with a message');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Cancel' });
        eq(await deckRows(page), ['Verbs'], 'the clashing name made no second Deck');
        eq(errors, [], 'no console errors');
        console.log('PASS: a blank or clashing Deck name is refused.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
