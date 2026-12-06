// What this test covers
// ----------------------
// After a Deck is made Josh sees "Added N, skipped M duplicates".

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

        await addDeck(page, 'Counted', 'one\nTwo\nONE\nthree\ntwo\n\nfour');
        eq(await notice(page), 'Added 4, skipped 2 duplicates', 'the result is reported');
        eq(errors, [], 'no console errors');
        console.log('PASS: result message shown.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
