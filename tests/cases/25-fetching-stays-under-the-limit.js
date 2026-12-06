// What this test covers
// ----------------------
// A Paste of 450 Words does not run into the API's 450-requests-per-window
// limit: the app stops short of it and holds the rest for the next window.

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

        await open();
        await addDeck(page, 'Big', Array.from({ length: 450 }, (_, i) => 'word' + i).join('\n'));
        while (fake.requests.length < 440) await new Promise((r) => setTimeout(r, 50));
        await new Promise((r) => setTimeout(r, 1500));
        eq(fake.requests.length, 440, 'the app holds back before reaching 450 requests');

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: fetching paces itself under the request limit.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
