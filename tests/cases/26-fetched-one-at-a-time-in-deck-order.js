// What this test covers
// ----------------------
// Waiting Words are fetched one request at a time, in Deck order: the first
// Deck made first, each Deck by Word position.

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

        fake.respond = async (word) => { await new Promise((r) => setTimeout(r, 30)); return found(word); };
        await open();
        await addDeck(page, 'Zeta', 'z1\nz2\nz3');
        await addDeck(page, 'Alpha', 'a1\na2');
        await waitFor(page, 'every Word to be fetched', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        const { words } = await storedWordRecords(page);
        const position = (text) => words.find((w) => w.text === text).position;
        eq(fake.requests.filter((w) => w[0] === 'z').sort((a, b) => position(a) - position(b)),
            fake.requests.filter((w) => w[0] === 'z'), 'each Deck is fetched in Word position order');
        eq(fake.requests.map((w) => w[0]), ['z', 'z', 'z', 'a', 'a'], 'the Decks are fetched in Deck order');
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
