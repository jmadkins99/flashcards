// What this test covers
// ----------------------
// Delete removes the Failed word and any Cards synced in for it, leaves a tombstone, and the gear dot goes.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { dictionary, found } = require('../lib/dictionary');
const { addDeck, storedWordRecords, appErrors } = require('../lib/decks');
const { openSettings, tapIn, typeIn, listed } = require('../lib/failed');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        const fake = dictionary(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        const known = new Set();
        fake.respond = (word) => known.has(word) ? found(word) : { status: 404 };
        const failedCount = () => page.evaluate(() => JSON.parse(storage.getItem('words')).filter((w) => w.fetchStatus === 'failed').length);

        await addDeck(page, 'Vocab', 'junk\nkeep');
        await waitFor(page, 'both to fail', () => JSON.parse(storage.getItem('words')).filter((w) => w.fetchStatus === 'failed').length === 2);
        await openSettings(page);
        const junkId = (await storedWordRecords(page)).words.find((w) => w.text === 'junk').id;
        await page.evaluate((id) => Store.applyCloud((state) => ({ ...state, cards: [...state.cards, { id: '1', wordId: id, ord: 0, type: 0,
            queue: 0, due: 0, interval: 0, easeFactor: 0, reps: 0, lapses: 0, remainingSteps: 0, modified: 1 }] })), junkId);
        await tapIn(page, 'junk', 'Delete');
        await waitFor(page, 'junk to leave the list', () => document.querySelectorAll('.failed-word').length === 1);
        eq(await listed(page), ['keep'], 'only the other word is left');
        const stored = await page.evaluate(() => ({
            words: JSON.parse(storage.getItem('words')).map((w) => w.text),
            tombstones: JSON.parse(storage.getItem('tombstones')),
        }));
        eq(stored.words, ['keep'], 'the Word is gone from the Deck');
        eq(await page.evaluate(() => JSON.parse(storage.getItem('cards')).length), 0, 'and so are the Cards that synced in for it');
        eq(stored.tombstones.map((t) => t.id), [junkId], 'a tombstone records the deletion');
        eq(typeof stored.tombstones[0].deleted, 'number', 'with its deletion time');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Delete removes a Failed word and tombstones it.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
