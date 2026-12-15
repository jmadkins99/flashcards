// What this test covers
// ----------------------
// Add cards saves the typed Front and Back as a Card, clears both boxes, puts
// the cursor back in Front and leaves the sheet open until Done.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { setValue } = require('../lib/forms');
const { FRONT, BACK, addDeck, openAddCards, typeCard, sheetClosed, storedWordRecords, appErrors } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addDeck(page, 'Capitals');
        eq((await storedWordRecords(page)).words, [], 'a new Deck is empty');
        await openAddCards(page, 'Capitals');
        await typeCard(page, '  France ', ' Paris  ');
        await waitFor(page, 'the boxes to clear', (f, b) => document.querySelector(f).value === '' && document.querySelector(b).value === '', FRONT, BACK);
        eq(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Front', 'the cursor is back in Front');
        eq(await page.evaluate(() => !!document.querySelector('.modal-overlay')), true, 'the sheet stays open');
        const { words, cards } = await storedWordRecords(page);
        eq([words.map((w) => [w.text, w.definition]), cards.length], [[['France', 'Paris']], 2], 'the Card is saved, trimmed, with its Directions');

        await typeCard(page, 'Spain', 'Madrid');
        await waitFor(page, 'the second Card', () => JSON.parse(storage.getItem('words')).length === 2);
        await tap(page, '.modal-overlay .modal-btn', { text: 'Done' });
        await sheetClosed(page);
        eq((await storedWordRecords(page)).words.map((w) => w.text), ['France', 'Spain'], 'Done closes the sheet, and both Cards stayed');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Add cards saves, clears, refocuses and stays open until Done.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
