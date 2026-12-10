// What this test covers
// ----------------------
// The Decks tab lists Decks alphabetically (ignoring case) and the Add deck
// button stays available once Decks exist.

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

        await addDeck(page, 'pears', 'a');
        await addDeck(page, 'Zebra', 'a');
        await addDeck(page, 'apples', 'a');
        await addDeck(page, 'Mango', 'a');
        eq(await deckRows(page), ['apples', 'Mango', 'pears', 'Zebra'], 'Decks are listed alphabetically');
        eq(await page.evaluate(() => Array.from(document.querySelectorAll('.content .add-deck-btn')).map((b) => b.textContent.trim())),
            ['Add deck'], 'the Add deck button is still there');
        await tap(page, '.add-deck-btn');
        await waitFor(page, 'the Add deck sheet', () => !!document.querySelector('.modal-overlay textarea'));
        eq(errors, [], 'no console errors');
        console.log('PASS: Decks alphabetical; Add deck stays.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
