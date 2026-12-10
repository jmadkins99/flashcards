// What this test covers
// ----------------------
// A 429 makes the app wait until the window reset the API reports (here
// Retry-After: 2) before asking again, and the Word is not marked Failed.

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

        fake.respond = (word, n) => (n === 1 ? { status: 429, headers: { 'Retry-After': '2' } } : found(word));
        // The case takes hold of the app's waits: a timer of a second or more is
        // kept, not run, so what the app waits for is read off it and the case
        // decides when the wait is over.
        await page.evaluateOnNewDocument(() => {
            const realSetTimeout = window.setTimeout;
            window.__longWaits = [];
            window.setTimeout = (fn, ms, ...args) => {
                if (ms >= 1000) { window.__longWaits.push({ fn, ms }); return 0; }
                return realSetTimeout(fn, ms, ...args);
            };
        });
        await open();
        await addDeck(page, 'Vocab', 'alpha\nbeta');
        await waitFor(page, 'the app to wait out the 429', () => window.__longWaits.length === 1);
        eq(await page.evaluate(() => window.__longWaits[0].ms), 2000, 'it waits the Retry-After of 2 seconds');
        eq(fake.requests.length, 1, 'nothing is asked for while the window is closed');
        eq((await statuses()).sort(), ['alpha:pending', 'beta:pending'], 'a 429 fails nothing');

        await page.evaluate(() => window.__longWaits[0].fn());
        await waitFor(page, 'both Words to be fetched after the reset', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        eq(fake.requests.length, 3, 'the refused request was asked again, then the next Word');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: a 429 waits until the reset the API reports.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
