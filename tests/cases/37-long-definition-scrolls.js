// What this test covers
// ----------------------
// A Definition too long for the Card is shown in full: it scrolls inside the
// Card, by touch, without Grading or flipping it, and stays inside the Card's
// edges. The swipe still works from the rest of the Card: an upward touch
// swipe on the label flips it.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow } = require('../lib/clock');
const { dictionary, found } = require('../lib/dictionary');
const { addDeck, appErrors } = require('../lib/decks');
const { openDeck, shown, storedCards } = require('../lib/study');
const { touchDrag } = require('../lib/touch');

const NOW = '2026-12-07T10:00:00-07:00';
const LONG = Array.from({ length: 40 }, (_, i) => 'sentence number ' + (i + 1) + ' of a very long Definition.').join(' ');

const geometry = (page) => page.evaluate(() => {
    const card = document.querySelector('.study-card:not(.leaving)').getBoundingClientRect();
    const el = document.querySelector('.study-definition');
    const r = el.getBoundingClientRect();
    return {
        overflowY: getComputedStyle(el).overflowY,
        fontSize: getComputedStyle(el).fontSize,
        scrolls: el.scrollHeight > el.clientHeight,
        scrollTop: el.scrollTop,
        atEnd: Math.ceil(el.scrollTop + el.clientHeight) >= el.scrollHeight,
        inside: r.top >= card.top && r.bottom <= card.bottom,
    };
});

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        dictionary(page).respond = (word) => found(word, [{ partOfSpeech: 'noun', definitions: [{ definition: LONG }] }]);
        await setNow(page, NOW);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        await addDeck(page, 'Vocab', 'one');
        await waitFor(page, 'every Definition', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        await openDeck(page, 'Vocab');
        // Whichever Card is first, get to the face that shows the Definition. The Word
        // fits, so wherever it shows it keeps its normal 34px.
        const wordSize = () => page.evaluate(() => {
            const el = document.querySelector('.study-word');
            return el && getComputedStyle(el).fontSize;
        });
        const wordFirst = await wordSize();
        if (wordFirst) eq(wordFirst, '34px', 'a Word that fits keeps its normal size');
        if (!(await page.evaluate(() => !!document.querySelector('.study-definition')))) {
            await touchDrag(page, '.study-side-label', 0, -180, 'end');
            await waitFor(page, 'the Definition', () => !!document.querySelector('.study-definition'));
        }
        const id = (await shown(page)).id;

        const start0 = await geometry(page);
        eq([start0.overflowY, start0.scrolls, start0.inside], ['auto', true, true], 'a long Definition scrolls inside the Card');
        eq(start0.fontSize, '14px', 'it has shrunk to the 14px minimum first');
        await touchDrag(page, '.study-definition', 0, -300, 'end');
        await waitFor(page, 'the Definition to scroll', () => document.querySelector('.study-definition').scrollTop > 0);
        eq((await shown(page)).id, id, 'scrolling kept the same Card');
        eq((await storedCards(page)).filter((c) => c.reps > 0).length, 0, 'scrolling Graded nothing');
        eq((await geometry(page)).inside, true, 'still inside the Card');

        for (let i = 0; i < 12 && !(await geometry(page)).atEnd; i++) await touchDrag(page, '.study-definition', 0, -300, 'end');
        eq((await geometry(page)).atEnd, true, 'the end of the Definition can be reached');

        // Up flips a Card not yet flipped, and Grades Easy one that is.
        const flipped = (await shown(page)).hints.length > 0;
        await touchDrag(page, '.study-side-label', 0, -180, 'end');
        if (flipped) {
            await waitFor(page, 'the Card to be Graded Easy', (id) => document.querySelector('.study-card:not(.leaving)').dataset.cardId !== id, id);
            eq((await storedCards(page)).find((c) => c.id === id).reps, 1, 'the swipe Graded the flipped Card');
        } else {
            // A Card that opened on the Definition shows its Word once flipped.
            await waitFor(page, 'the same Card to flip to its Word', (id) => {
                const card = document.querySelector('.study-card:not(.leaving)');
                return card.dataset.cardId === id && card.querySelectorAll('.grade-hint').length === 4 && !!card.querySelector('.study-word');
            }, id);
            eq(await wordSize(), '34px', 'a Word that fits keeps its normal size');
        }

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a long Definition scrolls and the swipe still works.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
