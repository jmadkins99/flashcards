// What this test covers
// ----------------------
// Undo puts back the Card's scheduling state exactly, the Study day's counts
// and the Sibling the Grade buried, and shows the Card unflipped. The
// restored state survives a reload.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow } = require('../lib/clock');
const { dictionary } = require('../lib/dictionary');
const { addDeck, deckCounts, appErrors } = require('../lib/decks');
const { openDeck, goToTab, shown, flip, swipeDirection, storedCards } = require('../lib/study');

const NOW = '2026-12-07T10:00:00-07:00';
const histories = (page) => page.evaluate(() => storage.getItem('histories'));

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
        await openDeck(page, 'Vocab');

        const cardsBefore = await storedCards(page);
        const historiesBefore = await histories(page);
        const first = await shown(page);
        await flip(page);
        await swipeDirection(page, 'up');
        await waitFor(page, 'the done card', () => !!document.querySelector('.study-done'));
        eq((await storedCards(page)).find((c) => c.ord === 1).queue, -2, 'the Grade buried the Sibling');
        eq(await histories(page) === historiesBefore, false, 'the history changed');

        await tap(page, '.undo-pill');
        await waitFor(page, 'the Card to return', () => !!document.querySelector('.study-card[data-card-id]'));
        const back = await shown(page);
        eq([back.id, back.side, back.hints.length, back.swipeUp], [first.id, 'Word', 0, true], 'the Card returns unflipped');
        eq(await storedCards(page), cardsBefore, 'the Cards, buried Sibling included, are exactly as before');
        eq(await histories(page), historiesBefore, 'the history is as before');
        await goToTab(page, 'Decks');
        eq(await deckCounts(page, 'Vocab'), 'New 1 · Learning 0 · Due 0', 'the counts are back');

        await page.reload({ waitUntil: 'networkidle0' });
        await waitForApp(page);
        eq(await storedCards(page), cardsBefore, 'the Cards survive a reload');
        eq(await histories(page), historiesBefore, 'the history survives a reload');
        eq(await deckCounts(page, 'Vocab'), 'New 1 · Learning 0 · Due 0', 'the counts survive a reload');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Undo restores the Card, counts and Sibling, and survives a reload.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
