// What this test covers
// ----------------------
// Choose file on the New Deck sheet makes the Deck with the imported Cards. If
// the Import is refused, no Deck is made and the sheet stays open.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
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

        await fillAddDeck(page, 'Bad start');
        await setShuffle(page, false);
        await importFile(page, 'ok,fine\nbroken\n');
        await pressAdd(page);
        eq(/Bad lines: 2\./.test(await formError(page)), true, 'the refusal lists the bad line');
        eq(await page.evaluate(() => !!document.querySelector('.modal-overlay')), true, 'the sheet stays open');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Cancel' });
        await sheetClosed(page);
        eq(await deckRows(page), [], 'a refused Import makes no Deck');

        await fillAddDeck(page, 'Fresh');
        await setShuffle(page, false);
        await importFile(page, 'one,1\ntwo,2\n');
        await pressAdd(page);
        await sheetClosed(page);
        eq(await deckRows(page), ['Fresh'], 'the Deck is made');
        eq(await storedPairs(page, 'Fresh'), [['one', '1'], ['two', '2']], 'with the imported Cards');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: New Deck imports a file, and a refusal makes no Deck.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
