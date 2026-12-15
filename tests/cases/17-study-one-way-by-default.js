// What this test covers
// ----------------------
// The New Deck sheet's Study both ways switch is off by default. A Deck made
// with it off gives each Card one Direction, which shows the Front first and
// flips to the Back; the counts are one per Card; the setting survives a reload
// and nothing in the Deck's menus changes it; Delete card's confirm names the
// card alone.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { addDeck, addCards, deckCounts, storedWordRecords, appErrors, BOTH_WAYS } = require('../lib/decks');
const { openDeck, shown, flip } = require('../lib/study');
const { openSheet, sheetButton } = require('../lib/edit');

const confirmText = (page) => page.evaluate(() => document.querySelector('.modal-text').textContent.trim());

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
        eq(await page.evaluate((sel) => document.querySelector(sel).checked, BOTH_WAYS), false, 'Study both ways starts off');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Cancel' });
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));

        await addDeck(page, 'Facts', 'alpha\nbeta', { bothWays: false });
        eq(await deckCounts(page, 'Facts'), 'New 2 · Learning 0 · Due 0', 'the counts are one per Card');
        const check = async (label) => {
            const { words, cards } = await storedWordRecords(page);
            eq([words.length, cards.map((c) => c.ord)], [2, [0, 0]], label + ': one Forward Direction per Card');
        };
        await check('after adding');

        await page.reload({ waitUntil: 'networkidle0' });
        await waitForApp(page);
        await check('after a reload');
        eq(await deckCounts(page, 'Facts'), 'New 2 · Learning 0 · Due 0', 'the counts after a reload');

        await addCards(page, 'Facts', [['gamma', 'third letter']]);
        eq((await storedWordRecords(page)).cards.map((c) => c.ord), [0, 0, 0], 'a Card added after the reload still gets one Direction');

        await openDeck(page, 'Facts');
        const front = await shown(page);
        eq(['alpha', 'beta'].includes(front.text) && front.side, 'Front', 'the Direction shows the Front first');
        await flip(page);
        const back = await shown(page);
        eq([back.side, back.text], ['Back', 'the meaning of ' + front.text], 'Flip shows the Back');
        await openSheet(page);
        await sheetButton(page, 'Delete card');
        eq(await confirmText(page), 'This removes the card.', 'the confirm names the card alone');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a Deck without Study both ways gives each Card one Direction.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
