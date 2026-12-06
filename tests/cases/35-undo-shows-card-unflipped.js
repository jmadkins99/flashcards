// What this test covers
// ----------------------
// Undo shows the Card unflipped. The only available Card is Graded Again and
// comes straight back through learn-ahead; flipped there, Undo must still
// show it with its Word side and no Grade hints.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow } = require('../lib/clock');
const { dictionary } = require('../lib/dictionary');
const { addDeck, appErrors } = require('../lib/decks');
const { openDeck, shown, flip, swipeDirection } = require('../lib/study');

const NOW = '2026-12-07T10:00:00-07:00';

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
        await addDeck(page, 'Vocab', 'one');
        await waitFor(page, 'every Definition', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        await openDeck(page, 'Vocab');

        const first = await shown(page);
        await flip(page);
        await swipeDirection(page, 'down');
        await waitFor(page, 'the Card back through learn-ahead', (id) => {
            const c = document.querySelector('.study-card:not(.leaving)');
            return !!c && c.dataset.cardId === id && !!c.querySelector('.card-hint');
        }, first.id);
        await flip(page);

        await tap(page, '.undo-pill');
        await waitFor(page, 'the pill to go', () => !document.querySelector('.undo-pill'));
        const back = await shown(page);
        eq(back.id, first.id, 'the Graded Card is back');
        eq(back.hints, [], 'no Grade hints');
        eq(back.swipeUp, true, 'it shows the swipe-up hint, unflipped');
        eq(back.side, first.side, 'it shows the side it started on');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Undo shows the Card unflipped.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
