// What this test covers
// ----------------------
// The Deck row's New, Learning and Due counts count only Cards, so a Word
// still waiting on its Definition and a Failed word are left out.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { dictionary, found } = require('../lib/dictionary');
const { addDeck, deckCounts, storedWordRecords, appErrors } = require('../lib/decks');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        const fake = dictionary(page);
        const open = async (waitUntil = 'networkidle0') => {
            await page.goto(server.url + '/index.html', { waitUntil });
            await waitForApp(page);
        };
        const statuses = async () => (await storedWordRecords(page)).words
            .sort((a, b) => a.position - b.position).map((w) => w.text + ':' + w.fetchStatus);

        fake.respond = (word) => word === 'ok1' || word === 'ok2' ? found(word) : word === 'gone' ? { status: 404 } : { status: 503 };
        await open();
        await addDeck(page, 'Vocab', 'ok1\nok2\ngone\nwaiting');
        await waitFor(page, 'the fetch to reach the waiting Word', () => JSON.parse(storage.getItem('words')).filter((w) => w.fetchStatus === 'done' || w.fetchStatus === 'failed').length === 3);
        eq(await deckCounts(page, 'Vocab'), 'New 2 · Learning 0 · Due 0', 'two Words with Definitions make two new Cards today, their Siblings waiting');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Deck row counts leave out waiting and Failed words.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
