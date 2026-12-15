// What this test covers
// ----------------------
// With Shuffle off, imported Cards enter in file order; with it on (the
// default) they are shuffled, repeatably under the seed. Either way they come
// after the Deck's existing Cards.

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
        await page.evaluateOnNewDocument(() => { window.__shuffleSeed = 12345; });
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        const fronts = Array.from({ length: 12 }, (_, i) => 'f' + i);
        const file = fronts.map((f) => f + ',b').join('\n');
        await addDeck(page, 'Ordered', 'existing');
        await openAddCards(page, 'Ordered');
        await setShuffle(page, false);
        await importFile(page, file);
        await importOutcome(page);
        eq((await storedPairs(page, 'Ordered')).map((p) => p[0]), ['existing', ...fronts], 'Shuffle off keeps file order after the existing Card');
        const positions = await page.evaluate(() => JSON.parse(storage.getItem('words')).map((w) => w.position));
        eq(new Set(positions).size, positions.length, 'every Card has its own place in the queue');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Done' });
        await sheetClosed(page);

        await addDeck(page, 'Mixed', 'existing');
        await openAddCards(page, 'Mixed');
        eq(await page.evaluate(() => document.querySelector('.shuffle-option input').checked), true, 'Shuffle is on by default');
        await importFile(page, file);
        await importOutcome(page);
        const stored = (await storedPairs(page, 'Mixed')).map((p) => p[0]);
        eq(stored[0], 'existing', 'the existing Card stays first');
        eq(stored.slice(1).sort(), fronts.slice().sort(), 'the same Cards are stored');
        eq(stored.slice(1).join() !== fronts.join(), true, 'the order differs from the file');
        eq(stored.slice(1), ['f1', 'f5', 'f6', 'f8', 'f10', 'f0', 'f2', 'f9', 'f7', 'f4', 'f3', 'f11'], 'the seeded order is repeatable');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Shuffle off keeps order, on shuffles, both after existing.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
