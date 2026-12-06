// What this test covers
// ----------------------
// With nothing due the stage shows a done card. A learning Card due later
// today is named on it and appears by itself once it is within the learn-ahead
// limit. A Word's Sibling is held back after one of its Cards is Graded, and
// shows up when the app returns to the foreground after the 4 AM rollover.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow, advanceClock, backgroundFor } = require('../lib/clock');
const { dictionary } = require('../lib/dictionary');
const { addDeck, deckCounts, appErrors } = require('../lib/decks');
const { openDeck, goToTab, shown, flip, swipeDirection, storedCards } = require('../lib/study');

const NOW = '2026-12-07T10:00:00-07:00';
const HOUR = 3600 * 1000;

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
        await addDeck(page, 'Vocab', 'prolix');
        await waitFor(page, 'the Definition', () => JSON.parse(storage.getItem('words'))[0].fetchStatus === 'done');
        eq(await deckCounts(page, 'Vocab'), 'New 1 · Learning 0 · Due 0', 'the Sibling waits, so one new Card shows');

        await openDeck(page, 'Vocab');
        const wordCard = await shown(page);
        eq(wordCard.side, 'Word', 'the Word card comes first');
        await flip(page);
        await swipeDirection(page, 'up');
        await waitFor(page, 'the done card', () => !!document.querySelector('.study-done'));
        const done = await shown(page);
        eq([done.done, done.next], [true, null], 'Easy leaves nothing due, and no learning Card is coming');
        eq((await storedCards(page)).find((c) => c.ord === 1).queue, -2, 'the Sibling is buried');
        await goToTab(page, 'Decks');
        eq(await deckCounts(page, 'Vocab'), 'New 0 · Learning 0 · Due 0', 'the Deck row shows nothing waiting');
        await goToTab(page, 'Flashcards');

        await backgroundFor(page, 18 * HOUR);
        await waitFor(page, 'the new Study day\'s Sibling', () => !!document.querySelector('.study-card[data-card-id]'));
        const sibling = await shown(page);
        eq([sibling.side, sibling.text], ['Definition', 'n. the meaning of prolix'], 'the Sibling shows after the 4 AM rollover');

        // A learning Card due in 45 minutes: named on the done card, then shown by itself.
        // (The reload starts the page's clock over at NOW.)
        await page.evaluate((nowSecs) => {
            const cards = JSON.parse(storage.getItem('cards'));
            const wait = cards.find((c) => c.ord === 1);
            Object.assign(wait, { type: 1, queue: 1, reps: 1, remainingSteps: 2, due: nowSecs + 45 * 60 });
            storage.setItem('cards', JSON.stringify(cards));
        }, Date.parse(NOW) / 1000);
        await page.reload({ waitUntil: 'networkidle0' });
        await waitForApp(page);
        await goToTab(page, 'Flashcards');
        await waitFor(page, 'the done card', () => !!document.querySelector('.study-done'));
        const waiting = await shown(page);
        eq(/^Next learning card at \d+:\d\d (AM|PM)$/.test(waiting.next), true, 'the done card says when the learning Card comes back: ' + waiting.next);
        await advanceClock(page, 30 * 60 * 1000);
        await waitFor(page, 'the learning Card to appear by itself', () => !!document.querySelector('.study-card[data-card-id]'));
        eq((await shown(page)).side, 'Definition', 'the learning Card appears when due');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: done card, learning Card by itself and Sibling after the rollover.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
