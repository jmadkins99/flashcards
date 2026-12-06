// What this test covers
// ----------------------
// A touch swipe that starts on the text of a short Word or Definition still
// flips and Grades: the text only scrolls when its content overflows, so it
// does not take vertical pans away from the stage.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor, tap } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow } = require('../lib/clock');
const { dictionary, found } = require('../lib/dictionary');
const { addDeck, appErrors } = require('../lib/decks');
const { openDeck, shown, waitForOtherCard } = require('../lib/study');
const { touchDrag } = require('../lib/touch');

// Too long for the Card at 18px, short enough to fit once the text has shrunk.
const MEDIUM = Array.from({ length: 12 }, (_, i) => 'sentence number ' + (i + 1) + ' of a Definition.').join(' ');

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
        await waitFor(page, 'every Definition', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        await openDeck(page, 'Vocab');

        // Over the text, up flips and down Grades Again, on whichever side shows.
        for (let i = 0; i < 2; i++) {
            const card = await shown(page);
            await touchDrag(page, '.study-text', 0, -180, 'end');
            await waitFor(page, 'the swipe over the text to flip', () => document.querySelectorAll('.grade-hint').length === 4);
            await touchDrag(page, '.study-text', 0, 180, 'end');
            await waitForOtherCard(page, card.id);
        }

        // A longer Definition shrinks to fit, so it is no scroll container and still Grades.
        dict.respond = (word) => found(word, [{ partOfSpeech: 'noun', definitions: [{ definition: MEDIUM }] }]);
        await tap(page, '.bottom-nav-btn', { text: /Decks/ });
        await addDeck(page, 'Long', 'alpha');
        await waitFor(page, 'the long Definition', () => JSON.parse(storage.getItem('words')).some((w) => w.text === 'alpha' && w.fetchStatus === 'done'));
        await openDeck(page, 'Long');
        if (!(await page.evaluate(() => !!document.querySelector('.study-definition')))) {
            await touchDrag(page, '.study-text', 0, -180, 'end');
            await waitFor(page, 'the Definition', () => !!document.querySelector('.study-definition'));
        }
        const fit = await page.evaluate(() => {
            const el = document.querySelector('.study-definition');
            return { size: parseFloat(getComputedStyle(el).fontSize), overflowY: getComputedStyle(el).overflowY, fits: el.scrollHeight <= el.clientHeight };
        });
        eq([fit.size < 18, fit.size >= 14, fit.overflowY, fit.fits], [true, true, 'hidden', true], 'the long Definition shrank to fit and does not scroll');
        const longCard = await shown(page);
        if (longCard.hints.length === 0) {
            await touchDrag(page, '.study-text', 0, -180, 'end');
            await waitFor(page, 'the swipe over the long text to flip', () => document.querySelectorAll('.grade-hint').length === 4);
        }
        await touchDrag(page, '.study-text', 0, -180, 'end');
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
