// What this test covers
// ----------------------
// A Paste of 450 Words does not run into the API's 450-requests-per-window
// limit: the app stops short of it, holds the rest, and fetches it once the
// window has reopened.

const { start } = require('../lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, waitFor } = require('../lib/browser');
const { eq } = require('../lib/assert');
const { setNow, advanceClock } = require('../lib/clock');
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

        // The window is five minutes of real time, so the case takes hold of the
        // app's long waits: a timer over a minute is kept, not run, and the case
        // fires it after moving the page clock past the window.
        await setNow(page, '2026-12-06T12:00:00-07:00');
        await page.evaluateOnNewDocument(() => {
            const realSetTimeout = window.setTimeout;
            window.__longWaits = [];
            window.setTimeout = (fn, ms, ...args) => {
                if (ms > 60000) { window.__longWaits.push({ fn, ms }); return 0; }
                return realSetTimeout(fn, ms, ...args);
            };
        });
        await open();
        await addDeck(page, 'Big', Array.from({ length: 450 }, (_, i) => 'word' + i).join('\n'));
        await waitFor(page, 'the app to hold back for the window', () => window.__longWaits.length === 1);
        eq(fake.requests.length, 440, 'the app holds back before reaching 450 requests');
        const wait = await page.evaluate(() => window.__longWaits[0].ms);
        eq(wait > 60000 && wait <= 5 * 60 * 1000, true, 'it waits for the window to reopen, at most five minutes');

        await advanceClock(page, 5 * 60 * 1000 + 1000);
        await page.evaluate(() => window.__longWaits[0].fn());
        await waitFor(page, 'every Word to be fetched once the window reopens', () => JSON.parse(storage.getItem('words')).every((w) => w.fetchStatus === 'done'));
        eq(fake.requests.length, 450, 'the held Words are fetched in the next window');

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
