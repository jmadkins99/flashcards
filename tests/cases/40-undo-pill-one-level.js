// What this test covers
// ----------------------
// The Undo pill is not in the header before a Grade and appears after one.
// Tapping it takes back that Grade and the pill goes away: Undo is one level.
// After two Grades Undo takes back only the second. Leaving the Deck for the
// Decks tab drops the pill, and it does not come back on returning.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow } = require('../lib/clock');
const { dictionary } = require('../lib/dictionary');
const { addDeck, appErrors } = require('../lib/decks');
const { openDeck, goToTab, shown, flip, swipeDirection, waitForOtherCard, storedCards } = require('../lib/study');

const NOW = '2026-12-07T10:00:00-07:00';
const pills = (page) => page.evaluate(() => document.querySelectorAll('.header .undo-pill').length);
const gradedCount = async (page) => (await storedCards(page)).filter((c) => c.reps > 0).length;

async function gradeGood(page) {
    const before = (await shown(page)).id;
    await flip(page);
    await swipeDirection(page, 'right');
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
        await addDeck(page, 'Vocab', 'one\ntwo\nthree');
        await waitFor(page, 'every Definition', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        await openDeck(page, 'Vocab');
        eq(await pills(page), 0, 'no pill before a Grade');

        await gradeGood(page);
        eq(await pills(page), 1, 'the pill appears after a Grade');
        await tap(page, '.undo-pill');
        await waitFor(page, 'the pill to go', () => !document.querySelector('.undo-pill'));
        eq(await gradedCount(page), 0, 'Undo took the Grade back');

        await gradeGood(page);
        await gradeGood(page);
        eq(await gradedCount(page), 2, 'two Cards are Graded');
        await tap(page, '.undo-pill');
        await waitFor(page, 'the pill to go', () => !document.querySelector('.undo-pill'));
        eq(await gradedCount(page), 1, 'Undo took back only the last Grade');
        eq(await pills(page), 0, 'no second level of Undo');

        await gradeGood(page);
        eq(await pills(page), 1, 'a new Grade brings the pill back');
        await goToTab(page, 'Decks');
        await waitFor(page, 'the pill to go on leaving the Deck', () => !document.querySelector('.undo-pill'));
        await goToTab(page, 'Flashcards');
        eq(await pills(page), 0, 'and it does not return');
        eq(await gradedCount(page), 2, 'the Grades stay');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Undo pill appears after a Grade, one level, gone on leaving.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
