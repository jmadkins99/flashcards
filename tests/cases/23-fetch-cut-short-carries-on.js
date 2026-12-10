// What this test covers
// ----------------------
// A fetch cut short by closing the app (here the request never answers and the
// page reloads) carries on at the next open.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { dictionary, found, trackAsked, waitForAsked } = require('../lib/dictionary');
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

        await trackAsked(page);
        fake.respond = () => 'hang';
        await open();
        await addDeck(page, 'Vocab', 'alpha\nbeta');
        await waitForAsked(page, 1);
        fake.respond = (word) => found(word);
        await open('load');
        await waitFor(page, 'both Words to be fetched', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        eq((await storedWordRecords(page)).cards.length, 4, 'both Words have their Cards');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a fetch cut short by closing the app carries on at the next open.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
