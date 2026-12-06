// What this test covers
// ----------------------
// Decks and Words survive a reload, and everything the app stored sits under
// the local namespace, never the live one.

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

        await addDeck(page, 'Keep', 'alpha\nbeta\ngamma');
        const before = await storedWords(page, 'Keep');
        await page.reload({ waitUntil: 'networkidle0' });
        await waitForApp(page);
        await waitFor(page, 'the Deck row after reload', () => !!document.querySelector('.deck-row'));
        eq(await deckRows(page), ['Keep'], 'the Deck is back after a reload');
        eq(await storedWords(page, 'Keep'), before, 'its Words are back in the same order');
        const keys = await page.evaluate(() => Object.keys(localStorage));
        eq(keys.length > 0 && keys.every((k) => k.startsWith('flashcards-local:')), true,
            'only the local namespace is written: ' + keys.join());
        eq(errors, [], 'no console errors');
        console.log('PASS: Decks and Words persist in the local namespace.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
