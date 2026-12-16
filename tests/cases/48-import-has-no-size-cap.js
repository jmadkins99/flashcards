// What this test covers
// ----------------------
// A large file (thousands of lines) imports with no cap.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, tap } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { addDeck, openAddCards, sheetClosed, deckRows, appErrors, fillAddDeck, pressAdd, formError } = require('../lib/decks');
const { importFile, setShuffle, importOutcome, storedPairs } = require('../lib/importing');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);

        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        const n = 3000;
        await addDeck(page, 'Big');
        await openAddCards(page, 'Big');
        await setShuffle(page, false);
        await importFile(page, Array.from({ length: n }, (_, i) => 'front' + i + ',back' + i).join('\n'));
        const outcome = await importOutcome(page);
        eq(outcome.message, 'Added ' + n + ' cards, skipped 0 duplicates.', 'every line was added');
        const pairs = await storedPairs(page, 'Big');
        eq([pairs.length, pairs[n - 1]], [n, ['front' + (n - 1), 'back' + (n - 1)]], 'all stored, in order');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a large Import has no cap.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
