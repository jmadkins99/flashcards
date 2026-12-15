// What this test covers
// ----------------------
// The New Deck sheet has a name and the Study both ways switch (case 17): no Paste box or other field. The Deck it
// makes is empty, with no Cards to study. (The name rules are case 10.)

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { setValue } = require('../lib/forms');
const { NAME, pressAdd, sheetClosed, deckCounts, storedWordRecords, appErrors } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await tap(page, '.add-deck-btn');
        await waitFor(page, 'the Add deck sheet', () => !!document.querySelector('.modal-overlay input'));
        eq(await page.evaluate(() => Array.from(document.querySelectorAll('.modal-overlay input:not([hidden]), .modal-overlay textarea, .modal-overlay select'))
            .map((e) => e.getAttribute('aria-label'))), ['Deck name', 'Study both ways', 'Shuffle'], 'the sheet has the name, the switch and the Shuffle box');
        eq(await page.evaluate(() => Array.from(document.querySelectorAll('.modal-overlay .modal-btn')).map((b) => b.textContent.trim())),
            ['Choose file', 'Add', 'Cancel'], 'and a visible Choose file button');
        await setValue(page, NAME, 'Empty');
        await pressAdd(page);
        await sheetClosed(page);
        eq(await deckCounts(page, 'Empty'), 'New 0 · Learning 0 · Due 0', 'the Deck has nothing to study');
        const stored = await storedWordRecords(page);
        eq([stored.words.length, stored.cards.length], [0, 0], 'the Deck holds no Cards');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: the New Deck sheet is a name, and the Deck starts empty.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
