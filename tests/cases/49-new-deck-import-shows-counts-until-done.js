// What this test covers
// ----------------------
// Creating a Deck from a file on the New Deck sheet leaves the sheet open with
// the Import's added and skipped counts and a Done button; the Deck and its
// Cards exist while the message shows, and Done only closes the sheet. A Deck
// made without a file still closes the sheet straight away.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { sheetClosed, deckRows, appErrors, fillAddDeck, pressAdd } = require('../lib/decks');
const { importFile, setShuffle, storedPairs } = require('../lib/importing');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);

        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await fillAddDeck(page, 'From file');
        await setShuffle(page, false);
        await importFile(page, 'one,1\ntwo,2\nONE,again\n');
        await pressAdd(page);
        await waitFor(page, 'the result', () => !!document.querySelector('.modal-overlay .import-result'));
        eq(await page.evaluate(() => document.querySelector('.import-result').textContent.trim()),
            'Added 2 cards, skipped 1 duplicate.', 'the sheet gives both counts');
        eq(await page.evaluate(() => !!document.querySelector('.modal-overlay input[aria-label="Deck name"]')), false,
            'the message takes the place of the fields');
        eq(await page.evaluate(() => Array.from(document.querySelectorAll('.modal-overlay .modal-btn')).map((b) => b.textContent.trim())),
            ['Done'], 'Done is the only button');
        eq(await deckRows(page), ['From file'], 'the Deck exists while the message shows');
        eq(await storedPairs(page, 'From file'), [['one', '1'], ['two', '2']], 'with its imported Cards');

        await tap(page, '.modal-overlay .modal-btn', { text: 'Done' });
        await sheetClosed(page);
        eq(await deckRows(page), ['From file'], 'Done only closes the sheet');
        eq(await storedPairs(page, 'From file'), [['one', '1'], ['two', '2']], 'and leaves the Cards alone');

        await fillAddDeck(page, 'Empty');
        await pressAdd(page);
        await sheetClosed(page);
        eq(await deckRows(page), ['Empty', 'From file'], 'a Deck without a file closes the sheet straight away');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: New Deck from a file shows the counts until Done.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
