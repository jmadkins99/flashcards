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

        let limitedAt = 0;
        fake.respond = (word, n) => {
            if (n === 1) { limitedAt = Date.now(); return { status: 429, headers: { 'Retry-After': '2' } }; }
            return found(word);
        };
        await open();
        await addDeck(page, 'Vocab', 'alpha\nbeta');
        while (fake.requests.length < 1) await new Promise((r) => setTimeout(r, 20));
        await new Promise((r) => setTimeout(r, 1000));
        eq(fake.requests.length, 1, 'nothing is asked for while the window is closed');
        eq((await statuses()).sort(), ['alpha:pending', 'beta:pending'], 'a 429 fails nothing');
        await waitFor(page, 'both Words to be fetched after the reset', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        eq(Date.now() - limitedAt >= 2000, true, 'the next request came after the reset');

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
