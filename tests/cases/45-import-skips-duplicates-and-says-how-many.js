// What this test covers
// ----------------------
// A Front matching an existing Card's or an earlier line's, ignoring case, is
// skipped, and the message gives the added and skipped counts.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, tap } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { addDeck, openAddCards, sheetClosed, deckRows, appErrors, fillAddDeck, pressAdd } = require('../lib/decks');
const { importFile, setShuffle, importOutcome, storedPairs } = require('../lib/importing');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);

        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addDeck(page, 'Dupes', 'Paris');
        await openAddCards(page, 'Dupes');
        await setShuffle(page, false);
        await importFile(page, 'PARIS,again\nRome,Italy\nrome,twice\nBerlin,Germany\n');
        const outcome = await importOutcome(page);
        eq(outcome.message, 'Added 2 cards, skipped 2 duplicates.', 'the message gives both counts');
        eq((await storedPairs(page, 'Dupes')).map((p) => p[0]), ['Paris', 'Rome', 'Berlin'], 'the first of each Front stays');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: duplicates are skipped and counted.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
