// What this test covers
// ----------------------
// A Deck stored without the Study both ways setting (every Deck made before
// the setting) counts as on: a Card added to it gets Forward and Reverse
// Directions, and Delete card's confirm names the reverse.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { seedLegacy } = require('../lib/legacy');
const { addCards, storedWordRecords, appErrors } = require('../lib/decks');
const { openDeck } = require('../lib/study');
const { openSheet, sheetButton } = require('../lib/edit');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await seedLegacy(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addCards(page, 'Old', [['epsilon', 'fifth letter']]);
        const { words, cards } = await storedWordRecords(page);
        const added = words.find((w) => w.text === 'epsilon');
        eq(cards.filter((c) => c.wordId === added.id).map((c) => c.ord).sort(), [0, 1], 'the new Card has Forward and Reverse Directions');

        await openDeck(page, 'Old');
        await openSheet(page);
        await sheetButton(page, 'Delete card');
        eq(await page.evaluate(() => document.querySelector('.modal-text').textContent.trim()),
            'This removes the card and its reverse.', 'the confirm names the reverse');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a Deck without the setting studies both ways.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
