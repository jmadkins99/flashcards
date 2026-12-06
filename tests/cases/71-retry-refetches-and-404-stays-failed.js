// What this test covers
// ----------------------
// Retry refetches a Failed word: a success gives it its Definition and two
// Cards at its existing position, and a 404 leaves it Failed.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { dictionary, found } = require('../lib/dictionary');
const { addDeck, storedWordRecords, appErrors } = require('../lib/decks');
const { openSettings, tapIn, typeIn, listed } = require('../lib/failed');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        const fake = dictionary(page);
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        const known = new Set();
        fake.respond = (word) => known.has(word) ? found(word) : { status: 404 };
        const failedCount = () => page.evaluate(() => JSON.parse(storage.getItem('words')).filter((w) => w.fetchStatus === 'failed').length);

        await addDeck(page, 'Vocab', 'alpha\nbeta\ngamma');
        await waitFor(page, 'all three to fail', () => JSON.parse(storage.getItem('words')).filter((w) => w.fetchStatus === 'failed').length === 3);
        const before = (await storedWordRecords(page)).words.find((w) => w.text === 'beta').position;
        await openSettings(page);

        await tapIn(page, 'alpha', 'Retry');
        for (let i = 0; fake.requests.filter((w) => w === 'alpha').length < 2; i++) {
            if (i > 250) throw new Error('Retry did not ask the dictionary again');
            await new Promise((r) => setTimeout(r, 20));
        }
        await waitFor(page, 'alpha to be Failed again', () => JSON.parse(storage.getItem('words')).filter((w) => w.fetchStatus === 'failed').length === 3);
        eq(fake.requests.filter((w) => w === 'alpha').length, 2, 'Retry asks the dictionary again');
        eq(await listed(page), ['alpha', 'beta', 'gamma'], 'a 404 leaves the word Failed');

        known.add('beta');
        await tapIn(page, 'beta', 'Retry');
        await waitFor(page, 'beta to get its Cards', () => JSON.parse(storage.getItem('cards')).length === 2);
        const { words, cards } = await storedWordRecords(page);
        const beta = words.find((w) => w.text === 'beta');
        eq(beta.fetchStatus, 'done', 'beta has its Definition');
        eq(beta.definition, 'n. the meaning of beta', 'the fetched Definition');
        const mine = cards.filter((c) => c.wordId === beta.id);
        eq(mine.map((c) => c.side).sort(), ['definition', 'word'], 'two Cards');
        eq(mine.map((c) => c.due), [before, before], 'at its existing position');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Retry refetches; success gives Cards, a 404 leaves it Failed.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
