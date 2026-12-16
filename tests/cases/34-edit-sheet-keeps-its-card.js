// What this test covers
// ----------------------
// The edit sheet is pinned to the Card it was opened on. When the study queue
// changes under it (here a Grade landing from outside, as a sync update or the
// learning tick would change it), the sheet keeps its Card and the draft, and
// Save edits that Card, not the Card now on top.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { appErrors, storedWordRecords } = require('../lib/decks');
const { shown } = require('../lib/study');
const { studyDeck, openSheet, sheetValues, fillSheet, sheetButton } = require('../lib/edit');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        await studyDeck(page, 'Vocab', 'alpha\nbeta');

        const first = await shown(page);
        const { cards, words } = await storedWordRecords(page);
        const wordId = cards.find((c) => c.id === first.id).wordId;
        const original = words.find((w) => w.id === wordId);
        await openSheet(page);
        await fillSheet(page, 'alpha-draft', 'a draft Back');

        await page.evaluate((cardId) => {
            const deck = Store.getState().decks[0];
            Store.grade(deck.id, cardId, 3, Date.now());
        }, first.id);
        await waitFor(page, 'the queue to move on', (id) => document.querySelector('.study-card:not(.leaving)').dataset.cardId !== id, first.id);

        eq(await sheetValues(page), { front: 'alpha-draft', back: 'a draft Back' }, 'the draft survives the queue change');
        await sheetButton(page, 'Save');
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        const after = (await storedWordRecords(page)).words;
        eq(after.find((w) => w.id === wordId).text, 'alpha-draft', 'Save edited the pinned Card');
        eq(after.filter((w) => w.id !== wordId).map((w) => w.text), words.filter((w) => w.id !== wordId).map((w) => w.text), 'the other Card is untouched');
        eq(original.text === 'alpha-draft', false, 'the edit really changed it');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: the edit sheet keeps its Card when the queue changes.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
