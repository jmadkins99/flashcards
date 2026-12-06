// What this test covers
// ----------------------
// The pencil on the Card on screen opens the edit sheet for its Word. Saving a
// new text and Definition updates both Cards and keeps both schedules, and
// changing the text does not ask the dictionary for a new Definition.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { dictionary } = require('../lib/dictionary');
const { appErrors, storedWordRecords } = require('../lib/decks');
const { shown, flip, swipeDirection, storedCards } = require('../lib/study');
const { studyDeck, openSheet, sheetValues, fillSheet, sheetButton, sheetOpen } = require('../lib/edit');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        const fake = dictionary(page);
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
        eq(await sheetValues(page), { text: 'one', definition: word.definition }, 'the sheet holds the Word and its Definition');
        const asked = fake.requests.length;
        await fillSheet(page, 'uno', 'a hand-written meaning');
        await sheetButton(page, 'Save');
        await waitFor(page, 'the sheet to close', () => !document.querySelector('.modal-overlay'));

        const after = await storedWordRecords(page);
        eq([after.words[0].id, after.words[0].text, after.words[0].definition], [word.id, 'uno', 'a hand-written meaning'], 'the Word is saved');
        eq(after.cards.map((c) => ({ id: c.id, due: c.due, interval: c.interval, reps: c.reps, type: c.type })), graded, 'both Cards keep their schedules');
        eq(fake.requests.length, asked, 'the text change did not refetch the Definition');
        eq(await sheetOpen(page), false, 'the sheet is closed');

        const now = await shown(page);
        eq(now.id, second.id, 'the Card on screen is unchanged');
        eq(now.text, 'uno', 'the Card on screen shows the edit');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: the edit sheet saves text and Definition, keeping schedules, with no refetch.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
