// What this test covers
// ----------------------
// A network error or a 5xx leaves the Word waiting, with no Cards and no Failed
// word, and it is fetched again the next time the app opens.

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

        fake.respond = (word) => word === 'alpha' ? 'network-failure' : word === 'beta' ? { status: 503 } : found(word);
        await open();
        await addDeck(page, 'Vocab', 'alpha\nbeta\ngamma');
        await waitFor(page, 'every Word to be tried', () => JSON.parse(storage.getItem('words')).filter((w) => w.fetchStatus === 'pending').length === 2 && JSON.parse(storage.getItem('cards')).length === 2);
        eq((await statuses()).sort(), ['alpha:pending', 'beta:pending', 'gamma:done'].sort(), 'only the failed requests stay waiting');
        eq((await storedWordRecords(page)).cards.length, 2, 'the Word that was fetched has its two Cards');
        fake.respond = (word) => found(word);
        await open();
        await waitFor(page, 'the waiting Words to be fetched', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        eq((await storedWordRecords(page)).cards.length, 6, 'every Word now has two Cards');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a network error or 5xx leaves the Word waiting until the next open.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
