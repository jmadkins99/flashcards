// What this test covers
// ----------------------
// Before a Flip only an upward swipe is live: sideways and downward swipes
// spring back. A Flip shows the other side and four hints, each a Grade with
// its next interval. Up, right, left and down Grade Easy, Good, Hard and Again
// (a short fast flick counts, a short slow drag springs back), the Card leaves
// in the swipe's direction and the next comes in. There are no Grade buttons,
// and the Deck row's counts follow each Grade.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow } = require('../lib/clock');
const { dictionary } = require('../lib/dictionary');
const { addDeck, deckCounts, appErrors } = require('../lib/decks');
const { openDeck, goToTab, shown, flip, swipe, swipeDirection, storedCards } = require('../lib/study');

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
        await addDeck(page, 'Vocab', 'one\ntwo\nthree\nfour');
        await waitFor(page, 'every Definition', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        eq(await deckCounts(page, 'Vocab'), 'New 4 · Learning 0 · Due 0', 'four Words show four new Cards');
        await openDeck(page, 'Vocab');

        const first = await shown(page);
        eq(await page.evaluate(() => document.querySelectorAll('.study button:not(.edit-pencil)').length), 0, 'there are no Grade buttons');
        for (const [dx, dy] of [[180, 0], [-180, 0], [0, 180]]) {
            await swipe(page, dx, dy);
            await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
            const after = await shown(page);
            eq([after.id, after.hints.length, after.swipeUp], [first.id, 0, true], `an unflipped Card ignores a swipe of ${dx},${dy}`);
        }
        eq((await storedCards(page)).every((c) => c.reps === 0), true, 'nothing was Graded');

        await flip(page);
        const flipped = await shown(page);
        eq([flipped.id, flipped.side, flipped.text], [first.id, 'Definition', 'n. the meaning of ' + first.text], 'the Flip shows the other side');
        // Anki's labels: steps inside the learn-ahead limit read "<10m", and the
        // 4 day Easy interval is fuzzed by the Card's id.
        eq(flipped.hints.map((h) => h.replace(/ · \d+d$/, ' · Nd')),
            ['easy:↑Easy · Nd', 'good:→Good · <10m', 'hard:←Hard · <6m', 'again:↓Again · <1m'],
            'each hint shows its Grade and next interval');

        await swipe(page, 40, 0, { stepDelay: 40 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        eq((await shown(page)).id, first.id, 'a slow drag below the threshold springs back');
        eq((await storedCards(page)).every((c) => c.reps === 0), true, 'and Grades nothing');

        const graded = {};
        const grade = async (direction, options) => {
            const before = await shown(page);
            if (!before.hints.length) await flip(page);
            await swipeDirection(page, direction, options);
            await waitFor(page, 'the Card to leave ' + direction, (d) => !!document.querySelector('.study-card.leaving.leave-' + d), direction);
            await waitFor(page, 'the leaving Card to go', () => !document.querySelector('.leaving') && !!document.querySelector('.study-card'));
            graded[direction] = before.id;
        };
        await grade('up');
        await grade('right');
        await grade('left', { steps: 3, stepDelay: 8 });
        await grade('down');

        const back = await shown(page);
        // Nothing else is left to show, so Anki's requeue puts the Again Card behind the next
        // learning Card (the Hard one) instead of showing it straight away.
        eq([back.id, back.swipeUp, back.hints.length], [graded.left, true, 0], 'the Again Card waits behind the next learning Card, unflipped');

        const now = Date.parse(NOW) / 1000;
        // Learning steps are fuzzed by up to a quarter, and the clock has ticked on.
        const minutesOut = (card, step) => {
            const minutes = (card.due - now) / 60;
            return minutes >= step * 0.9 && minutes <= step * 1.25 + 0.5 ? 'ok' : minutes;
        };
        const cards = new Map((await storedCards(page)).map((c) => [c.id, c]));
        const easy = cards.get(graded.up);
        eq([easy.type, easy.interval >= 3 && easy.interval <= 5], [2, true], 'up Graded Easy');
        const good = cards.get(graded.right);
        eq([good.type, good.remainingSteps, minutesOut(good, 10)], [1, 1, 'ok'], 'right Graded Good');
        const hard = cards.get(graded.left);
        eq([hard.type, hard.remainingSteps, minutesOut(hard, 6)], [1, 2, 'ok'], 'a short flick left Graded Hard');
        const again = cards.get(graded.down);
        eq([again.type, again.remainingSteps, minutesOut(again, 1)], [1, 2, 'ok'], 'down Graded Again');

        await goToTab(page, 'Decks');
        eq(await deckCounts(page, 'Vocab'), 'New 0 · Learning 3 · Due 0', 'the Deck row counts follow the Grades');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Flip, hints and the four swipe Grades.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
