// What this test covers
// ----------------------
// Delete asks for a confirm; Cancel keeps the Deck. Confirming removes the
// Deck, its Words and its Cards, and leaves tombstones for the Deck and its
// Words. Other Decks are untouched.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setValue } = require('../lib/forms');
const { PASTE, pressAdd, addDeck, deckRows, formError, notice, storedWords, storedWordRecords, appErrors, rowTap, fillAddWords, menuTap } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        await addDeck(page, 'Doomed', 'a\nb');
        await addDeck(page, 'Safe', 'c');
        await waitFor(page, 'every Word to get its Definition', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        await menuTap(page, 'Doomed', 'Delete');
        await waitFor(page, 'the confirm', () => !!document.querySelector('.modal-overlay'));
        await tap(page, '.modal-overlay .modal-btn', { text: 'Cancel' });
        eq(await deckRows(page), ['Doomed', 'Safe'], 'Cancel keeps the Deck');

        const doomed = await page.evaluate(() => JSON.parse(storage.getItem('decks')).find((d) => d.name === 'Doomed').id);
        await menuTap(page, 'Doomed', 'Delete');
        await tap(page, '.modal-overlay .modal-btn', { text: 'Delete' });
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        eq(await deckRows(page), ['Safe'], 'the Deck is gone');
        const stored = await storedWordRecords(page);
        eq(stored.words.map((w) => w.text), ['c'], 'its Words are gone');
        eq(stored.cards.length, 2, 'its Cards are gone');
        const tombstones = await page.evaluate(() => JSON.parse(storage.getItem('tombstones')));
        eq(tombstones.length, 3, 'a tombstone for the Deck and each of its two Words');
        eq(tombstones.filter((t) => t.kind === 'deck').map((t) => t.id), [doomed], 'the Deck has its tombstone');
        eq(tombstones.every((t) => t.deleted > 0), true, 'each tombstone has a deletion time');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Delete confirms, then removes the Deck, Words and Cards.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
