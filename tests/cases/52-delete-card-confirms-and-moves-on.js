// What this test covers
// ----------------------
// Delete card asks for a confirm; Cancel keeps the Card. Confirming removes the
// Card and both its Directions, leaves a tombstone, and the Flashcards tab moves on
// to the next Card.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { appErrors, storedWordRecords } = require('../lib/decks');
const { shown } = require('../lib/study');
const { studyDeck, openSheet, sheetButton } = require('../lib/edit');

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
        const doomed = (await storedWordRecords(page)).cards.find((c) => c.id === first.id).wordId;
        await openSheet(page);
        await sheetButton(page, 'Delete card');
        await waitFor(page, 'the confirm', () => !!document.querySelector('.modal-title') && /^Delete /.test(document.querySelector('.modal-title').textContent));
        await sheetButton(page, 'Cancel');
        await waitFor(page, 'the sheet back', () => !!document.querySelector('.modal [aria-label="Front"]'));
        eq((await storedWordRecords(page)).words.length, 2, 'Cancel keeps the Card');
        await sheetButton(page, 'Cancel');
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));

        await openSheet(page);
        await sheetButton(page, 'Delete card');
        await sheetButton(page, 'Delete');
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));
        const stored = await storedWordRecords(page);
        eq(stored.words.some((w) => w.id === doomed), false, 'the Card is gone');
        eq(stored.words.length, 1, 'the other Card stays');
        eq(stored.cards.length, 2, 'both its Directions are gone');
        eq(stored.cards.every((c) => c.wordId !== doomed), true, 'no Direction of it remains');
        const tombstones = await page.evaluate(() => JSON.parse(storage.getItem('tombstones')));
        eq(tombstones.map((t) => [t.id, t.kind]), [[doomed, 'word']], 'a tombstone for the Card');

        await waitFor(page, 'the next Card', (id) => !!document.querySelector('.study-card:not(.leaving)[data-card-id]') && document.querySelector('.study-card:not(.leaving)').dataset.cardId !== id, first.id);
        const next = await shown(page);
        eq(stored.cards.some((c) => c.id === next.id), true, 'the next Card is one of the remaining Card');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Delete card confirms, then removes the Card and its Directions.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
