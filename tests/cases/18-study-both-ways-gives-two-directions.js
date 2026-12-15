// What this test covers
// ----------------------
// A Deck made with Study both ways on gives each Card Forward and Reverse
// Directions: Reverse shows the Back first, and the Sibling rule holds (Grading
// one buries the other). The setting survives a reload, and Delete card's
// confirm names the card and its reverse.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { addDeck, addCards, deckCounts, storedWordRecords, appErrors } = require('../lib/decks');
const { goToTab, openDeck, shown, flip, swipeDirection, storedCards } = require('../lib/study');
const { setNow, backgroundFor } = require('web-test-kit/lib/clock');
const { openSheet, sheetButton } = require('../lib/edit');

const NOW = '2026-12-07T10:00:00-07:00';
const HOUR = 3600 * 1000;

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await setNow(page, NOW);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addDeck(page, 'Vocab', 'prolix', { bothWays: true });
        eq((await storedWordRecords(page)).cards.map((c) => c.ord).sort(), [0, 1], 'Forward and Reverse Directions');
        await page.reload({ waitUntil: 'networkidle0' });
        await waitForApp(page);
        eq(await deckCounts(page, 'Vocab'), 'New 1 · Learning 0 · Due 0', 'the Sibling waits, so one Card shows');

        await openDeck(page, 'Vocab');
        const forward = await shown(page);
        eq([forward.side, forward.text], ['Front', 'prolix'], 'Forward shows the Front first');
        await flip(page);
        await swipeDirection(page, 'up');
        await waitFor(page, 'the done card', () => !!document.querySelector('.study-done'));
        eq((await storedCards(page)).find((c) => c.ord === 1).queue, -2, 'the Sibling is buried');

        await backgroundFor(page, 18 * HOUR);
        await waitFor(page, 'the Reverse Direction', () => !!document.querySelector('.study-card[data-card-id]'));
        const shownReverse = await shown(page);
        eq([shownReverse.side, shownReverse.text], ['Back', 'the meaning of prolix'], 'Reverse shows the Back first');
        await openSheet(page);
        await sheetButton(page, 'Delete card');
        eq(await page.evaluate(() => document.querySelector('.modal-text').textContent.trim()),
            'This removes the card and its reverse.', 'the confirm names the card and its reverse');

        await sheetButton(page, 'Cancel');
        await sheetButton(page, 'Cancel');
        await goToTab(page, 'Decks');
        await addCards(page, 'Vocab', [['verbose', 'wordy']]);
        eq((await storedWordRecords(page)).cards.map((c) => c.ord).sort(), [0, 0, 1, 1], 'a Card added after the reload still gets both Directions');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Study both ways gives Forward and Reverse Directions.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
