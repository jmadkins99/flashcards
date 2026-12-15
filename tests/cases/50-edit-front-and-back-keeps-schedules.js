// What this test covers
// ----------------------
// The pencil on the Card on screen opens the edit sheet for its Card, labelled Front and
// Back. Saving a new Front and Back updates the Card and keeps both Directions'
// schedules.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { appErrors, storedWordRecords } = require('../lib/decks');
const { shown, flip, swipeDirection, storedCards } = require('../lib/study');
const { studyDeck, openSheet, sheetValues, fillSheet, sheetButton, sheetOpen } = require('../lib/edit');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        await studyDeck(page, 'Vocab', 'one');

        const first = await shown(page);
        await flip(page);
        await swipeDirection(page, 'down');
        await waitFor(page, 'the Again Card back', () => !document.querySelector('.leaving') && !!document.querySelector('.study-card[data-card-id]'));
        const second = await shown(page);
        eq(second.id, first.id, 'the Again Card comes back');
        const graded = (await storedCards(page)).map((c) => ({ id: c.id, due: c.due, interval: c.interval, reps: c.reps, type: c.type }));
        eq(graded.some((c) => c.reps === 1), true, 'one Card has a schedule of its own');

        await openSheet(page);
        const { words: [word] } = await storedWordRecords(page);
        eq(await sheetValues(page), { front: 'one', back: word.definition }, 'the sheet holds the Front and the Back');
        await fillSheet(page, 'uno', 'a hand-written meaning');
        await sheetButton(page, 'Save');
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));

        const after = await storedWordRecords(page);
        eq([after.words[0].id, after.words[0].text, after.words[0].definition], [word.id, 'uno', 'a hand-written meaning'], 'the Card is saved');
        eq(after.cards.map((c) => ({ id: c.id, due: c.due, interval: c.interval, reps: c.reps, type: c.type })), graded, 'both Directions keep their schedules');
        eq(await sheetOpen(page), false, 'the sheet is closed');

        const now = await shown(page);
        eq(now.id, second.id, 'the Card on screen is unchanged');
        eq(now.text, 'uno', 'the Card on screen shows the edit');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: the edit sheet saves Front and Back, keeping schedules.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
