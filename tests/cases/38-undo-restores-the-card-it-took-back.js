// What this test covers
// ----------------------
// Undo puts the Graded Card back at the front of the queue, as Anki does, even
// when the Deck mixes New and Review Cards. Two Words are learned on day one;
// on day five their Review Cards are due among the New ones. Grade three Cards,
// Undo, and the Card Graded last is the one on screen again, followed by the
// Card that followed it before.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow, backgroundFor } = require('../lib/clock');
const { dictionary } = require('../lib/dictionary');
const { addDeck, waitForDeckCounts, appErrors } = require('../lib/decks');
const { openDeck, shown, flip, swipeDirection, waitForOtherCard, storedCards } = require('../lib/study');

const NOW = '2026-12-07T10:00:00-07:00';
const DAY = 24 * 3600 * 1000;

// Flips the Card and Grades it Easy by swiping up, then waits for the next one.
async function gradeEasy(page) {
    const before = (await shown(page)).id;
    await flip(page);
    await swipeDirection(page, 'up');
    await waitForOtherCard(page, before);
}

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        dictionary(page);
        await setNow(page, NOW);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        await addDeck(page, 'Vocab', 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight');
        await waitForDeckCounts(page, 'Vocab', 'New 8 · Learning 0 · Due 0');
        await openDeck(page, 'Vocab');

        await gradeEasy(page);
        await gradeEasy(page);
        eq((await storedCards(page)).filter((c) => c.reps > 0).length, 2, 'two Cards are Graded');

        // Day five: those Review Cards are due, among the New ones.
        await backgroundFor(page, 5 * DAY);
        await waitFor(page, 'a Card on the new Study day', () => !!document.querySelector('.study-card[data-card-id]'));

        await gradeEasy(page);
        const second = (await shown(page)).id;
        await gradeEasy(page);
        const third = (await shown(page)).id;
        const thirdBefore = (await storedCards(page)).find((c) => c.id === third);
        await gradeEasy(page);
        const fourth = (await shown(page)).id;
        await tap(page, '.undo-pill');
        await waitFor(page, 'the pill to go', () => !document.querySelector('.undo-pill'));
        eq((await shown(page)).id, third, 'Undo shows the Card Graded last, not another one');
        eq((await storedCards(page)).find((c) => c.id === third), thirdBefore, 'Undo took its Grade out of the schedule');
        await gradeEasy(page);
        eq((await shown(page)).id, fourth, 'the Card that followed it before follows it again');
        await gradeEasy(page);
        eq((await shown(page)).id !== second, true, 'the rest of the queue is not Graded again');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Undo restores the Card it took back to the front.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
