// What this test covers
// ----------------------
// A touch swipe that starts on the text of a short Word or Definition still
// flips and Grades, in all four directions and with the Grade each direction
// gives: the text only scrolls when its content overflows, so it does not take
// pans away from the stage. Text that fits keeps its normal size.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow } = require('../lib/clock');
const { dictionary, found } = require('../lib/dictionary');
const { addDeck, waitForDeckCounts, appErrors } = require('../lib/decks');
const { openDeck, shown, storedCards, waitForOtherCard } = require('../lib/study');
const { touchDrag } = require('../lib/touch');

// Too long for the Card at 18px, short enough to fit once the text has shrunk.
const MEDIUM = Array.from({ length: 12 }, (_, i) => 'sentence number ' + (i + 1) + ' of a Definition.').join(' ');

const TEXT = '.study-card:not(.leaving) .study-text';
const NOW = '2026-12-07T10:00:00-07:00';

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        const dict = dictionary(page);
        await setNow(page, NOW);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        await addDeck(page, 'Vocab', 'one\ntwo\nthree\nfour');
        await waitForDeckCounts(page, 'Vocab', 'New 4 · Learning 0 · Due 0');
        await openDeck(page, 'Vocab');

        // Over the text, up flips, then each direction Grades, on whichever side shows.
        const textSize = () => page.evaluate(() => getComputedStyle(document.querySelector('.study-card:not(.leaving) .study-text')).fontSize);
        const graded = {};
        for (const [direction, dx, dy] of [['up', 0, -180], ['right', 180, 0], ['left', -180, 0], ['down', 0, 180]]) {
            const card = await shown(page);
            eq(await textSize(), card.side === 'Word' ? '34px' : '18px', 'text that fits keeps its normal size');
            await touchDrag(page, TEXT, 0, -180, 'end');
            await waitFor(page, 'the swipe over the text to flip', () => document.querySelectorAll('.grade-hint').length === 4);
            eq(await textSize(), card.side === 'Word' ? '18px' : '34px', 'the other side keeps its normal size too');
            await touchDrag(page, TEXT, dx, dy, 'end');
            await waitForOtherCard(page, card.id);
            graded[direction] = card.id;
        }
        // A learning delay of `step` minutes is fuzzed by up to 25%, at most 5 minutes
        // (js/scheduler.js learningIvlWithFuzz), and never shortened; the clock has
        // ticked since NOW by `elapsed` at most.
        const now = Date.parse(NOW) / 1000;
        const elapsed = (await page.evaluate(() => Date.now())) / 1000 - now;
        const minutesOut = (card, step) => {
            const minutes = (card.due - now) / 60;
            const fuzz = Math.min(step * 0.25, 5);
            return minutes >= step && minutes < step + fuzz + elapsed / 60 ? 'ok' : minutes;
        };
        const cards = new Map((await storedCards(page)).map((c) => [c.id, c]));
        const easy = cards.get(graded.up);
        eq([easy.type, easy.interval >= 3 && easy.interval <= 5], [2, true], 'up over the text Graded Easy');
        const good = cards.get(graded.right);
        eq([good.type, good.remainingSteps, minutesOut(good, 10)], [1, 1, 'ok'], 'right over the text Graded Good');
        const hard = cards.get(graded.left);
        eq([hard.type, hard.remainingSteps, minutesOut(hard, 5.5)], [1, 2, 'ok'], 'left over the text Graded Hard');
        const again = cards.get(graded.down);
        eq([again.type, again.remainingSteps, minutesOut(again, 1)], [1, 2, 'ok'], 'down over the text Graded Again');

        // A longer Definition shrinks to fit, so it is no scroll container and still Grades.
        dict.respond = (word) => found(word, [{ partOfSpeech: 'noun', definitions: [{ definition: MEDIUM }] }]);
        await tap(page, '.bottom-nav-btn', { text: /Decks/ });
        await addDeck(page, 'Long', 'alpha');
        await waitForDeckCounts(page, 'Long', 'New 1 · Learning 0 · Due 0');
        await openDeck(page, 'Long');
        if (!(await page.evaluate(() => !!document.querySelector('.study-definition')))) {
            await touchDrag(page, TEXT, 0, -180, 'end');
            await waitFor(page, 'the Definition', () => !!document.querySelector('.study-definition'));
        }
        const fit = await page.evaluate(() => {
            const el = document.querySelector('.study-definition');
            return { size: parseFloat(getComputedStyle(el).fontSize), overflowY: getComputedStyle(el).overflowY, fits: el.scrollHeight <= el.clientHeight };
        });
        eq([fit.size < 18, fit.size >= 14, fit.overflowY, fit.fits], [true, true, 'hidden', true], 'the long Definition shrank to fit and does not scroll');
        const longCard = await shown(page);
        if (longCard.hints.length === 0) {
            await touchDrag(page, TEXT, 0, -180, 'end');
            await waitFor(page, 'the swipe over the long text to flip', () => document.querySelectorAll('.grade-hint').length === 4);
        }
        await touchDrag(page, TEXT, 0, -180, 'end');
        await waitForOtherCard(page, longCard.id);

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: vertical swipes over short text flip and Grade.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
