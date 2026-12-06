// What this test covers
// ----------------------
// Waiting Words are fetched one request at a time, in Deck order: the first
// Deck made first, each Deck by Word position.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { dictionary, found } = require('../lib/dictionary');
const { addDeck, deckCounts, storedWords, appErrors } = require('../lib/decks');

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

        fake.respond = async (word) => { await new Promise((r) => setTimeout(r, 30)); return found(word); };
        await open();
        await addDeck(page, 'Zeta', 'z1\nz2\nz3');
        await addDeck(page, 'Alpha', 'a1\na2');
        await waitFor(page, 'every Word to be fetched', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        const zeta = await storedWords(page, 'Zeta'); // texts in position order
        const alpha = await storedWords(page, 'Alpha');
        eq(fake.requests, [...zeta, ...alpha],
            'the Decks are fetched in Deck order, each Deck in Word position order');
        eq(fake.maxInFlight, 1, 'one request at a time');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: Words are fetched one request at a time, in Deck order.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
