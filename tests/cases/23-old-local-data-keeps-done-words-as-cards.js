// What this test covers
// ----------------------
// Old local data with done, waiting and Failed Words loads with only the done
// ones, as Cards with unchanged schedules, and the waiting and Failed ones
// are tombstoned (once, and the deletion is stored across a reload).

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { seedLegacy, LEGACY_CARDS } = require('../lib/legacy');
const { storedWordRecords, appErrors } = require('../lib/decks');
const { openDeck, shown } = require('../lib/study');

const tombstones = (page) => page.evaluate(() => JSON.parse(storage.getItem('tombstones')).map((t) => [t.id, t.kind]).sort());

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        await seedLegacy(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        const check = async (label) => {
            const { words, cards } = await storedWordRecords(page);
            eq(words.map((w) => [w.text, w.definition]), [['alpha', 'n. first letter'], ['beta', 'n. second letter']], label + ': only the done Words stay, as Cards');
            eq(cards, LEGACY_CARDS.filter((c) => c.wordId !== 'w'), label + ': their schedules are unchanged');
            eq(await tombstones(page), [['f', 'word'], ['w', 'word']], label + ': the waiting and Failed Words are tombstoned');
        };
        await check('on load');
        await waitFor(page, 'the Old Deck', () => document.querySelectorAll('.deck-row').length === 1);
        await openDeck(page, 'Old');
        eq((await shown(page)).side, 'Front', 'the Cards study as Directions');
        await page.reload({ waitUntil: 'networkidle0' });
        await waitForApp(page);
        await check('after a reload');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: old done Words carry on as Cards; waiting and Failed ones are tombstoned.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
