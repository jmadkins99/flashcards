// What this test covers
// ----------------------
// A drag the browser interrupts (a pointercancel) snaps the Card back and
// never Grades, even when it had travelled past the swipe threshold. A normal
// touch swipe of the same length still Grades, so the cancel is what differs.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow } = require('../lib/clock');
const { dictionary } = require('../lib/dictionary');
const { addDeck, appErrors } = require('../lib/decks');
const { openDeck, shown, flip, storedCards, waitForOtherCard } = require('../lib/study');
const { touchDrag } = require('../lib/touch');

const NOW = '2026-12-07T10:00:00-07:00';
const gradedCount = async (page) => (await storedCards(page)).filter((c) => c.reps > 0).length;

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
        await addDeck(page, 'Vocab', 'one\ntwo');
        await waitFor(page, 'every Definition', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        await openDeck(page, 'Vocab');
        await flip(page);
        const before = (await shown(page)).id;

        await touchDrag(page, '.study-stage', 180, 0, 'cancel');
        await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));
        eq(await gradedCount(page), 0, 'a cancelled drag Grades nothing');
        const after = await shown(page);
        eq(after.id, before, 'the same Card stays');
        eq(after.hints.length, 4, 'still flipped');
        eq(await page.evaluate(() => document.querySelector('.study-card:not(.leaving)').style.transform), '', 'the Card is put back');

        await touchDrag(page, '.study-stage', 180, 0, 'end');
        await waitForOtherCard(page, before);
        eq(await gradedCount(page), 1, 'the same drag, lifted, Grades');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a cancelled drag never Grades.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
