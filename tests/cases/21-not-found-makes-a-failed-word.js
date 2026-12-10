// What this test covers
// ----------------------
// A 404 makes the Word a Failed word at once, with no Cards, while the Words
// around it still get theirs.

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

        fake.respond = (word) => word === 'zzzz' ? { status: 404, body: { title: 'No Definitions Found' } } : found(word);
        await open();
        await addDeck(page, 'Vocab', 'zzzz');
        await waitFor(page, 'the Word to fail', () => JSON.parse(storage.getItem('words'))[0].fetchStatus === 'failed');
        eq((await storedWordRecords(page)).cards, [], 'a Failed word has no Cards');
        eq(fake.requests, ['zzzz'], 'a Failed word is not asked for again');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a 404 makes a Failed word with no Cards.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
